"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import CameraCapture from "@/components/CameraCapture";
import { api, type Course, photoUrl, type Photo } from "@/lib/api";
import { ANALYSIS_PROCEDURES } from "@/lib/analysis";
import { cropToBlob, loadImage } from "@/lib/canvas";
import { computeFaceRegion, detectLandmarks, foreheadMarginFor } from "@/lib/face";

function CaptureInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const kind = params.get("kind") ?? "sitting";
  const sitting = Number(params.get("sitting") ?? 0);
  const ghostId = params.get("ghost");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Uploading…");
  const [error, setError] = useState<string | null>(null);

  // Measure the just-captured sitting photo (deterministic colour metrics +
  // Gemini counts/grade). Runs on the baseline sitting and every sitting after.
  // Non-fatal: a failed analysis must never block saving the photo.
  //
  // Region handling: normally we send the MediaPipe full-face crop. If no full
  // face is detected (e.g. a cheek/zone close-up), we fall back to the whole
  // captured image — it is already just facial skin — tagged region_kind
  // "partial" so the timeline never silently mixes full-face and zone shots.
  const runAnalysis = async (photo: Photo, blob: Blob, procedureKey: string) => {
    try {
      setStatus("Analyzing skin…");
      const img = await loadImage(URL.createObjectURL(blob));
      const lm = await detectLandmarks(img);

      let crop: Blob;
      let regionKind: "full_face" | "partial";
      if (lm) {
        const region = computeFaceRegion(
          lm,
          img.naturalWidth,
          img.naturalHeight,
          foreheadMarginFor(procedureKey)
        );
        crop = await cropToBlob(img, region);
        regionKind = "full_face";
      } else {
        crop = blob; // whole close-up; backend strips EXIF on ingest
        regionKind = "partial";
      }

      const form = new FormData();
      form.append("course_id", id);
      form.append("photo_id", photo.id);
      form.append("sitting", String(photo.sitting));
      form.append("region_kind", regionKind);
      form.append("crop", crop, "crop.jpg");
      await api.postForm("/analyze", form);
    } catch {
      /* analysis is supplementary — swallow and continue to the course view */
    }
  };

  const upload = async (blob: Blob) => {
    setBusy(true);
    setStatus("Uploading…");
    setError(null);
    try {
      const form = new FormData();
      form.append("course_id", id);
      form.append("sitting", String(sitting));
      form.append("kind", kind);
      form.append("file", blob, "photo.jpg");
      const photo = await api.postForm<Photo>("/photos", form);

      if (kind === "sitting") {
        const course = await api.get<Course>(`/courses/${id}`);
        if (ANALYSIS_PROCEDURES.has(course.procedure_key)) {
          await runAnalysis(photo, blob, course.procedure_key);
        }
      }
      router.push(`/course/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">
        Capture {kind === "sitting" ? `sitting ${sitting}` : `“${kind}” photo`}
      </h1>
      <p className="text-sm text-slate-600">
        Use consistent lighting and face the camera straight on.
        {ghostId && " Align the patient with the ghost of the previous photo."}
      </p>
      {error && <p className="text-sm text-amber-700">{error}</p>}
      {busy ? (
        <p className="animate-pulse text-sky-700">{status}</p>
      ) : (
        <CameraCapture
          ghostSrc={ghostId ? photoUrl(ghostId) : undefined}
          onCapture={upload}
        />
      )}
    </div>
  );
}

export default function CapturePage() {
  return (
    <Suspense>
      <CaptureInner />
    </Suspense>
  );
}
