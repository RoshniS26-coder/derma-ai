"use client";

import { useRef, useState } from "react";
import { loadImage } from "@/lib/canvas";
import { computeBotoxRegion, computeBotoxZones, detectLandmarks, drawMesh } from "@/lib/face";

/**
 * Standalone demo of the AI pipeline for consultations and sales demos —
 * upload any (stock/test) photo and see the MediaPipe mesh, treatment zones,
 * and the privacy crop, without needing a patient record.
 */
export default function HowAiWorksPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const analyze = async (file: File) => {
    setStatus("Detecting face landmarks…");
    setDone(false);
    try {
      const url = URL.createObjectURL(file);
      const img = await loadImage(url);
      URL.revokeObjectURL(url);
      const lm = await detectLandmarks(img);
      if (!lm) {
        setStatus("No face detected — try a clear, front-facing photo.");
        return;
      }
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const canvas = canvasRef.current!;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);

      const mesh = document.createElement("canvas");
      mesh.width = w;
      mesh.height = h;
      drawMesh(mesh, lm);
      ctx.drawImage(mesh, 0, 0);

      ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
      ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
      ctx.lineWidth = Math.max(2, w / 500);
      for (const z of computeBotoxZones(lm, w, h)) {
        ctx.fillRect(z.box.x, z.box.y, z.box.w, z.box.h);
        ctx.strokeRect(z.box.x, z.box.y, z.box.w, z.box.h);
      }
      const region = computeBotoxRegion(lm, w, h);
      ctx.setLineDash([12, 8]);
      ctx.strokeStyle = "rgba(52, 211, 153, 0.95)";
      ctx.strokeRect(region.x, region.y, region.w, region.h);
      ctx.setLineDash([]);

      setStatus(null);
      setDone(true);
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">How the AI works</h1>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
        <li>
          <b>MediaPipe face mapping (in your browser)</b> — 478 3D landmarks locate the
          face, eyebrows, and wrinkle zones. Nothing is uploaded for this step.
        </li>
        <li>
          <b>Treatment zones</b> (amber) — forehead lines, glabella, crow&apos;s feet —
          are computed from the landmarks by clinical rules coded into the app.
        </li>
        <li>
          <b>Privacy crop</b> (dashed green) — only this de-identified region is sent to
          the generative AI, never the full face.
        </li>
        <li>
          <b>One AI generation</b> smooths the wrinkles; the intensity slider then blends
          it with the original instantly, on-device.
        </li>
      </ol>

      <label className="inline-block cursor-pointer rounded-lg bg-sky-600 px-5 py-2 font-semibold text-white hover:bg-sky-500">
        Try it — upload a test photo
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && analyze(e.target.files[0])}
        />
      </label>
      <p className="text-xs text-slate-500">
        Demo only — use stock/test photos here, not patient photos.
      </p>

      {status && <p className="text-sm text-amber-700">{status}</p>}
      <canvas
        ref={canvasRef}
        className={`w-full rounded-lg border border-slate-300 ${done ? "" : "hidden"}`}
      />
    </div>
  );
}
