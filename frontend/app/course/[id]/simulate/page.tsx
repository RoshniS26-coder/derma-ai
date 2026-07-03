"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, photoUrl, type Course, type Region } from "@/lib/api";
import { cropToBlob, loadImage } from "@/lib/canvas";
import {
  computeBotoxRegion,
  computeBotoxZones,
  computeFaceRegion,
  detectLandmarks,
  drawMesh,
  foreheadMarginFor,
  type Zone,
} from "@/lib/face";

/**
 * Analysis + generation screen. Shows the patient how the AI "sees" their
 * face (MediaPipe mesh + treatment zones), exactly which crop will be sent
 * to the AI service, then runs the single Nano Banana Pro generation.
 */
export default function SimulatePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<{ img: HTMLImageElement; region: Region; photoId: string } | null>(null);
  const [phase, setPhase] = useState<"loading" | "analyzed" | "generating">("loading");
  const [zones, setZones] = useState<Zone[]>([]);
  const [isBotox, setIsBotox] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const course = await api.get<Course>(`/courses/${id}`);
        const botox = course.procedure?.mode === "simulation";
        setIsBotox(botox);
        // Botox previews run on the "before" photo; tracking procedures
        // (acne/pigmentation) run on the baseline sitting photo.
        const source = botox
          ? (course.photos ?? []).filter((p) => p.kind === "before").at(-1)
          : (course.photos ?? []).filter((p) => p.kind === "sitting")[0];
        if (!source) {
          setError(
            botox
              ? "No ‘Before’ photo on this course yet — capture it first."
              : "No sitting photo yet — capture sitting 1 first."
          );
          return;
        }
        const img = await loadImage(photoUrl(source.id));
        const lm = await detectLandmarks(img);
        if (cancelled) return;
        if (!lm) {
          setError("No face detected in the photo. Retake it facing the camera.");
          return;
        }

        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const region = botox
          ? computeBotoxRegion(lm, w, h)
          : computeFaceRegion(lm, w, h, foreheadMarginFor(course.procedure_key));
        const zoneList = botox ? computeBotoxZones(lm, w, h) : [];
        stateRef.current = { img, region, photoId: source.id };
        setZones(zoneList);

        const canvas = canvasRef.current!;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);

        // 478-point mesh — the "how the AI sees your face" moment
        const mesh = document.createElement("canvas");
        mesh.width = w;
        mesh.height = h;
        drawMesh(mesh, lm);
        ctx.drawImage(mesh, 0, 0);

        // treatment zones
        ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
        ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
        ctx.lineWidth = Math.max(2, w / 500);
        for (const z of zoneList) {
          ctx.fillRect(z.box.x, z.box.y, z.box.w, z.box.h);
          ctx.strokeRect(z.box.x, z.box.y, z.box.w, z.box.h);
        }

        // the privacy crop actually uploaded
        ctx.setLineDash([12, 8]);
        ctx.strokeStyle = "rgba(52, 211, 153, 0.95)";
        ctx.strokeRect(region.x, region.y, region.w, region.h);
        ctx.setLineDash([]);

        setPhase("analyzed");
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const generate = async () => {
    const state = stateRef.current;
    if (!state) return;
    setPhase("generating");
    setError(null);
    try {
      const crop = await cropToBlob(state.img, state.region);
      const form = new FormData();
      form.append("course_id", id);
      form.append("source_photo_id", state.photoId);
      form.append("region", JSON.stringify(state.region));
      form.append("crop", crop, "crop.jpg");
      await api.postForm("/simulate", form);
      router.push(`/course/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setPhase("analyzed");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">Face analysis — how the AI works</h1>
      <p className="text-sm text-slate-600">
        MediaPipe maps <b>478 facial landmarks</b> in the browser
        {isBotox ? " to find the treatment zones (amber)" : " to locate the face"}. Only
        the dashed <span className="text-emerald-700">green region</span>{" "}
        {isBotox
          ? "— forehead and eye area, no full face —"
          : "— the facial treatment area, without identifying metadata —"}{" "}
        is sent to the AI for the {isBotox ? "simulation" : "expected-progress preview"}.
      </p>
      {error && <p className="text-sm text-amber-700">{error}</p>}

      <canvas ref={canvasRef} className="w-full rounded-lg border border-slate-300" />

      {phase === "analyzed" && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={generate}
            className="rounded-lg bg-violet-600 px-5 py-2 font-semibold text-white hover:bg-violet-500"
          >
            ✨ {isBotox ? "Generate simulation" : "Generate expected-progress preview"}
          </button>
          {zones.length > 0 && (
            <span className="text-xs text-slate-500">
              Zones: {zones.map((z) => z.label).join(" · ")}
            </span>
          )}
        </div>
      )}
      {phase === "generating" && (
        <p className="animate-pulse text-violet-800">
          Generating with Nano Banana Pro… (~15–25 s, one-time per photo — the intensity
          slider afterwards is instant)
        </p>
      )}
    </div>
  );
}
