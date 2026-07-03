"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type Procedure } from "@/lib/api";

const PHASE_LABELS: Record<number, string> = {
  1: "Available now",
  2: "Coming soon — Phase 2",
  3: "Coming soon — Phase 3",
  4: "Coming soon — Phase 4",
};

/** Placeholder exemplar art — licensed clinical stock to be dropped in later. */
function Exemplar({ name }: { name: string }) {
  const hue = [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % 360;
  return (
    <div
      className="flex h-24 items-end rounded-md p-2 text-[10px] text-white/70"
      style={{
        background: `linear-gradient(120deg, hsl(${hue},45%,28%), hsl(${(hue + 60) % 360},45%,18%))`,
      }}
    >
      Exemplar before/after — licensed image placeholder
    </div>
  );
}

export default function CatalogPage() {
  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<Procedure[]>("/procedures").then(setProcedures).catch((e) => setError(e.message));
  }, []);

  const phases = [1, 2, 3, 4];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Procedures</h1>
        <p className="mt-1 text-sm text-slate-600">
          Show patients real before/after progress — and AI previews where clinically
          appropriate. Phase 1 is live; the rest of the roadmap is below.
        </p>
      </div>
      {error && <p className="text-amber-700 text-sm">Backend not reachable: {error}</p>}

      {phases.map((phase) => {
        const items = procedures.filter((p) => p.phase === phase);
        if (!items.length) return null;
        return (
          <section key={phase}>
            <h2 className={`mb-3 text-sm font-semibold uppercase tracking-wide ${phase === 1 ? "text-sky-700" : "text-slate-500"}`}>
              {PHASE_LABELS[phase]}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((p) => (
                <div
                  key={p.key}
                  className={`rounded-xl border p-4 ${
                    p.active
                      ? "border-sky-300 bg-white"
                      : "border-slate-200 bg-slate-50 opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{p.name}</h3>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        p.mode === "simulation"
                          ? "bg-violet-100 text-violet-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {p.mode === "simulation" ? "AI preview" : "Progress tracking"}
                    </span>
                  </div>
                  <p className="mt-2 min-h-16 text-sm text-slate-600">{p.blurb}</p>
                  {p.active ? (
                    <Link
                      href={`/patients?procedure=${p.key}`}
                      className="mt-3 inline-block rounded-lg bg-sky-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-sky-500"
                    >
                      Start with a patient →
                    </Link>
                  ) : (
                    <div className="mt-3">
                      <Exemplar name={p.name} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
