"use client";

import { useEffect, useRef, useState } from "react";
import { photoUrl, type Region, type Simulation } from "@/lib/api";
import { loadImage, stitchAndBlend } from "@/lib/canvas";

const STAGES = [
  { intensity: 0, label: "Now (baseline)" },
  { intensity: 0.35, label: "Expected mid-course" },
  { intensity: 0.7, label: "Expected late-course" },
  { intensity: 1, label: "Expected end of course" },
];

/**
 * AI expected-progress strip for tracking procedures (acne/pigmentation):
 * a single Gemini generation of the expected end result, with intermediate
 * stages blended client-side — one API call, illustrative labels throughout.
 */
export default function ProgressSequence({
  simulation,
  sourcePhotoId,
  onRegenerate,
}: {
  simulation: Simulation;
  sourcePhotoId: string;
  onRegenerate?: () => void;
}) {
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const region: Region = JSON.parse(simulation.region);
        const [original, crop] = await Promise.all([
          loadImage(photoUrl(sourcePhotoId)),
          loadImage(photoUrl(simulation.result_photo_id!)),
        ]);
        if (cancelled) return;
        STAGES.forEach((stage, i) => {
          const canvas = refs.current[i];
          if (canvas) stitchAndBlend(canvas, original, crop, region, stage.intensity);
        });
        setReady(true);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [simulation, sourcePhotoId]);

  if (error) return <p className="text-sm text-amber-700">{error}</p>;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-800">
        ⚠️ AI-illustrated expected progress — an estimate to explain the treatment
        journey. Actual results vary by person and adherence;{" "}
        <b>not a guarantee of results</b>. Real progress is tracked in the photo
        timeline below.
      </div>
      {!ready && <p className="text-sm text-slate-500">Preparing sequence…</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STAGES.map((stage, i) => (
          <figure key={stage.label}>
            <canvas
              ref={(el) => {
                refs.current[i] = el;
              }}
              className={`w-full rounded-lg border ${
                i === 0 ? "border-slate-300" : "border-violet-300"
              }`}
            />
            <figcaption
              className={`mt-1 text-xs ${
                i === 0 ? "text-slate-600" : "text-violet-700"
              }`}
            >
              {i === 0 ? stage.label : `✨ ${stage.label}`}
            </figcaption>
          </figure>
        ))}
      </div>
      {onRegenerate && (
        <button
          onClick={onRegenerate}
          className="rounded-lg border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100"
        >
          ↻ Regenerate
        </button>
      )}
    </div>
  );
}
