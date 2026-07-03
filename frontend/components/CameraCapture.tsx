"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { canvasToBlob } from "@/lib/canvas";

/**
 * Guided camera capture. When `ghostSrc` is set (previous sitting's photo),
 * it is overlaid semi-transparently so the patient can be aligned to the same
 * angle/framing — what makes before/after comparisons credible.
 */
export default function CameraCapture({
  ghostSrc,
  onCapture,
}: {
  ghostSrc?: string;
  onCapture: (blob: Blob) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ghostOpacity, setGhostOpacity] = useState(0.4);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setReady(true);
        }
      })
      .catch((e) => setError(`Camera unavailable: ${e.message}. Use file upload below.`));
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const capture = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    onCapture(await canvasToBlob(canvas));
  }, [onCapture]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="block w-full" />
        {ghostSrc && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={ghostSrc}
            alt="Previous photo alignment guide"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            style={{ opacity: ghostOpacity }}
          />
        )}
        {error && (
          <p className="p-4 text-sm text-amber-700">{error}</p>
        )}
      </div>

      {ghostSrc && (
        <label className="flex items-center gap-3 text-sm text-slate-600">
          Alignment ghost
          <input
            type="range"
            min={0}
            max={0.8}
            step={0.05}
            value={ghostOpacity}
            onChange={(e) => setGhostOpacity(Number(e.target.value))}
            className="w-40 accent-sky-600"
          />
        </label>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={capture}
          disabled={!ready}
          className="rounded-lg bg-sky-600 px-5 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
        >
          📷 Capture
        </button>
        <span className="text-sm text-slate-500">or</span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-200 file:px-4 file:py-2 file:text-slate-800"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onCapture(f);
          }}
        />
      </div>
    </div>
  );
}
