"use client";

import { useRef, useState } from "react";

/** Split-view before/after comparison with a draggable divider. */
export default function CompareSlider({
  beforeSrc,
  afterSrc,
  beforeLabel = "Before",
  afterLabel = "After",
}: {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const [pos, setPos] = useState(50);
  const ref = useRef<HTMLDivElement>(null);

  const move = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  };

  return (
    <div
      ref={ref}
      className="relative select-none overflow-hidden rounded-lg border border-slate-300 touch-none"
      onPointerMove={(e) => e.buttons === 1 && move(e.clientX)}
      onPointerDown={(e) => move(e.clientX)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={beforeSrc} alt={beforeLabel} className="block w-full" draggable={false} />
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={afterSrc} alt={afterLabel} className="block w-full" draggable={false} />
      </div>
      <div
        className="absolute inset-y-0 w-0.5 bg-sky-600"
        style={{ left: `${pos}%` }}
      >
        <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-sky-600 text-white flex items-center justify-center text-xs font-bold shadow">
          ⇄
        </div>
      </div>
      <span className="absolute left-2 top-2 rounded bg-black/60 text-white px-2 py-0.5 text-xs">
        {beforeLabel}
      </span>
      <span className="absolute right-2 top-2 rounded bg-black/60 text-white px-2 py-0.5 text-xs">
        {afterLabel}
      </span>
    </div>
  );
}
