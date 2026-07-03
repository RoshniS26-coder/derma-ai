"use client";

import { type Analysis } from "@/lib/api";
import { type MetricRow, parseAnalyses } from "@/lib/analysis";

/**
 * Per-sitting AI skin analysis for acne + pigmentation courses. Shows the latest
 * sitting's metrics with the change since baseline, then a per-sitting history.
 * Displayed on the baseline sitting and after every subsequent sitting.
 *
 * These are assistive estimates measured from the real photo — NOT a diagnosis.
 * AI metrics are shown as ranges; colour metrics are computed locally. The metric
 * set is procedure-specific but uniformly shaped (see lib/analysis.ts), so this
 * one component renders both.
 */

const GRADE_STYLE: Record<string, string> = {
  clear: "bg-emerald-100 text-emerald-800",
  "almost clear": "bg-emerald-100 text-emerald-800",
  mild: "bg-lime-100 text-lime-800",
  moderate: "bg-amber-100 text-amber-800",
  severe: "bg-rose-100 text-rose-800",
};

/** Improvement arrow: lower is better for every metric we track. */
function Delta({ now, base }: { now?: number; base?: number }) {
  if (now === undefined || base === undefined || now === base) return null;
  const better = now < base;
  const diff = Math.round((now - base) * 10) / 10;
  return (
    <span className={better ? "text-emerald-600" : "text-rose-600"}>
      {" "}
      {better ? "▼" : "▲"} {Math.abs(diff)} vs baseline
    </span>
  );
}

function RegionChip({ kind }: { kind: "full_face" | "partial" }) {
  return (
    <span
      className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${
        kind === "partial"
          ? "bg-indigo-100 text-indigo-800"
          : "bg-slate-100 text-slate-600"
      }`}
    >
      {kind === "partial" ? "zone crop" : "full face"}
    </span>
  );
}

function Tile({ row, base }: { row: MetricRow; base?: number }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{row.label}</p>
      <p className="text-lg font-semibold text-slate-800">
        {row.value}
        {row.unit && <span className="text-sm font-normal text-slate-500">{row.unit}</span>}
      </p>
      <p className="text-xs">
        <Delta now={row.numeric} base={base} />
      </p>
    </div>
  );
}

export default function SkinAnalysis({
  analyses,
  procedureKey,
}: {
  analyses: Analysis[];
  procedureKey: string;
}) {
  const parsed = parseAnalyses(analyses, procedureKey);
  if (!parsed.length) return null;

  const latest = parsed[parsed.length - 1];
  // Compare only against the earliest sitting framed the SAME way — a full-face
  // baseline vs a cheek close-up would make the delta meaningless.
  const baseline = parsed.find((p) => p.regionKind === latest.regionKind)!;
  const isBaseline = latest.sitting === baseline.sitting;
  const baseByKey = new Map(baseline.rows.map((r) => [r.key, r.numeric]));
  const columns = latest.rows;
  const mixedRegions = new Set(parsed.map((p) => p.regionKind)).size > 1;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
        🔬 <b>AI skin analysis</b> — assistive estimate measured from the real
        photo, <b>not a diagnosis</b>. AI figures are ranges; colour metrics are
        computed locally. Use alongside clinical judgement.
      </div>

      <div>
        <p className="mb-2 text-sm font-medium text-slate-600">
          Sitting {latest.sitting}
          {isBaseline ? " (baseline)" : ` · vs baseline (sitting ${baseline.sitting})`}
          <RegionChip kind={latest.regionKind} />
          {latest.grade && (
            <span
              className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                GRADE_STYLE[latest.grade] ?? "bg-slate-100 text-slate-700"
              }`}
            >
              {latest.grade}
            </span>
          )}
        </p>
        {latest.regionKind === "partial" && (
          <p className="mb-1 text-xs text-indigo-700">
            Analysed from a zone close-up (no full face detected). Percentages are
            relative to the visible zone, not the whole face.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {latest.rows.map((row) => (
            <Tile
              key={row.key}
              row={row}
              base={isBaseline ? undefined : baseByKey.get(row.key)}
            />
          ))}
        </div>
        {latest.summary && (
          <p className="mt-2 text-sm text-slate-600">“{latest.summary}”</p>
        )}
        {latest.aiError && (
          <p className="mt-2 text-xs text-amber-700">
            AI assessment unavailable this run (colour metrics still measured):{" "}
            {latest.aiError}
          </p>
        )}
      </div>

      {mixedRegions && (
        <p className="text-xs text-amber-700">
          ⚠️ This timeline mixes full-face and zone-crop sittings — compare
          same-region rows only; cross-region numbers are not directly comparable.
        </p>
      )}

      {parsed.length > 1 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1 pr-3">Sitting</th>
                <th className="py-1 pr-3">Region</th>
                <th className="py-1 pr-3">Grade</th>
                {columns.map((c) => (
                  <th key={c.key} className="py-1 pr-3">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parsed.map((p) => {
                const byKey = new Map(p.rows.map((r) => [r.key, r]));
                return (
                  <tr key={p.sitting} className="border-t border-slate-100">
                    <td className="py-1 pr-3 font-medium">{p.sitting}</td>
                    <td className="py-1 pr-3 text-xs text-slate-500">
                      {p.regionKind === "partial" ? "zone" : "full face"}
                    </td>
                    <td className="py-1 pr-3">{p.grade ?? "—"}</td>
                    {columns.map((c) => (
                      <td key={c.key} className="py-1 pr-3">
                        {byKey.get(c.key)?.value ?? "—"}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
