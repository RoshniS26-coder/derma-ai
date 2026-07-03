"use client";

import { useEffect, useRef, useState } from "react";
import { photoUrl, type Region, type Simulation } from "@/lib/api";
import { loadImage, stitchAndBlend } from "@/lib/canvas";
import {
  BROW_DELTA_TOLERANCE,
  browHeightDelta,
  detectLandmarks,
} from "@/lib/face";

type BrowCheck = { status: "checking" | "ok" | "warn" | "unavailable"; delta?: number };

/**
 * Renders a completed simulation: original photo with the AI-edited crop
 * stitched back at its source coordinates, blended by the intensity slider
 * (single generation, client-side compositing — locked decision).
 *
 * Includes the doctor-only sanity strip: side-by-side + automated brow-lock
 * check against MediaPipe landmarks.
 */
export default function SimulationViewer({
  simulation,
  sourcePhotoId,
  onRegenerate,
}: {
  simulation: Simulation;
  sourcePhotoId: string;
  onRegenerate?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<{
    original: HTMLImageElement;
    crop: HTMLImageElement;
    region: Region;
  } | null>(null);
  const [intensity, setIntensity] = useState(1);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [browCheck, setBrowCheck] = useState<BrowCheck>({ status: "checking" });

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
        imagesRef.current = { original, crop, region };
        setReady(true);

        // Brow-lock sanity check on the fully-applied (100%) result.
        const full = document.createElement("canvas");
        stitchAndBlend(full, original, crop, region, 1);
        const [lmBefore, lmAfter] = await Promise.all([
          detectLandmarks(original),
          detectLandmarks(full),
        ]);
        if (cancelled) return;
        if (!lmBefore || !lmAfter) {
          setBrowCheck({ status: "unavailable" });
        } else {
          const delta = browHeightDelta(lmBefore, lmAfter);
          setBrowCheck({
            status: delta <= BROW_DELTA_TOLERANCE ? "ok" : "warn",
            delta,
          });
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [simulation, sourcePhotoId]);

  useEffect(() => {
    const imgs = imagesRef.current;
    const canvas = canvasRef.current;
    if (!ready || !imgs || !canvas) return;
    stitchAndBlend(canvas, imgs.original, imgs.crop, imgs.region, intensity);
  }, [ready, intensity]);

  if (error) return <p className="text-sm text-amber-700">{error}</p>;
  if (!ready) return <p className="text-sm text-slate-500">Loading simulation…</p>;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-800">
        ⚠️ AI simulation — a visual estimate only, <b>not a guarantee of results</b>.
      </div>

      <canvas ref={canvasRef} className="w-full rounded-lg border border-slate-300" />

      <label className="block">
        <span className="mb-1 flex justify-between text-sm text-slate-600">
          <span>Effect intensity (maps to treatment dose discussion)</span>
          <span className="font-mono text-sky-700">{Math.round(intensity * 100)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={intensity}
          onChange={(e) => setIntensity(Number(e.target.value))}
          className="w-full accent-sky-600"
        />
      </label>

      {/* Doctor-only sanity strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold text-slate-700">Doctor check</span>
          {browCheck.status === "checking" && (
            <span className="text-slate-500">Running brow-position check…</span>
          )}
          {browCheck.status === "ok" && (
            <span className="text-emerald-700">
              ✓ Brow position preserved (Δ {(browCheck.delta! * 100).toFixed(2)}% of face height)
            </span>
          )}
          {browCheck.status === "warn" && (
            <span className="text-amber-700">
              ⚠ Brow height changed by {(browCheck.delta! * 100).toFixed(2)}% — review before
              showing the patient, or regenerate.
            </span>
          )}
          {browCheck.status === "unavailable" && (
            <span className="text-slate-500">Brow check unavailable (face not detected)</span>
          )}
          {onRegenerate && (
            <button
              onClick={onRegenerate}
              className="ml-auto rounded-lg border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100"
            >
              ↻ Regenerate
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Verify skin tone and identity are unchanged (Fitzpatrick IV–V drift check) before
          presenting. Model: {simulation.model}
        </p>
      </div>
    </div>
  );
}
