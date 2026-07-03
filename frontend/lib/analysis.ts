import { type Analysis, type AnalysisMetrics } from "./api";

// Procedures with a per-sitting AI skin analysis. Mirror of the backend set.
export const ANALYSIS_PROCEDURES = new Set(["acne", "pigmentation"]);

/** One display metric. For every supported metric, lower is better (improvement). */
export type MetricRow = {
  key: string;
  label: string;
  value: string; // rendered text, e.g. "10–15" or "67.3"
  unit?: string;
  numeric?: number; // comparison basis for the vs-baseline delta
};

export type ParsedAnalysis = {
  sitting: number;
  created_at: string;
  regionKind: "full_face" | "partial";
  grade?: string;
  summary?: string;
  aiError?: string;
  rows: MetricRow[];
};

const band = (r?: [number, number]) => (r ? `${r[0]}–${r[1]}` : "—");
const mid = (r?: [number, number]) => (r ? (r[0] + r[1]) / 2 : undefined);

/** Procedure-specific metric layout — the only place the two shapes diverge. */
function rowsFor(procedureKey: string, m: AnalysisMetrics): MetricRow[] {
  if (procedureKey === "pigmentation") {
    return [
      {
        key: "patches",
        label: "Dark patches",
        value: band(m.patches?.dark_patches),
        numeric: mid(m.patches?.dark_patches),
      },
      {
        key: "affected",
        label: "Affected area",
        value: band(m.affected_area_pct),
        unit: "%",
        numeric: mid(m.affected_area_pct),
      },
      {
        key: "unevenness",
        label: "Tone unevenness",
        value: String(m.pigmentation?.unevenness_index ?? "—"),
        unit: " idx",
        numeric: m.pigmentation?.unevenness_index,
      },
      {
        key: "darkness",
        label: "Dark coverage",
        value: String(m.pigmentation?.darkness_area_pct ?? "—"),
        unit: "%",
        numeric: m.pigmentation?.darkness_area_pct,
      },
    ];
  }
  // acne (default)
  return [
    {
      key: "inflammatory",
      label: "Inflammatory lesions",
      value: band(m.counts?.inflammatory),
      numeric: mid(m.counts?.inflammatory),
    },
    {
      key: "comedones",
      label: "Comedones",
      value: band(m.counts?.comedones),
      numeric: mid(m.counts?.comedones),
    },
    {
      key: "marks",
      label: "Post-acne marks",
      value: band(m.counts?.marks),
      numeric: mid(m.counts?.marks),
    },
    {
      key: "redness",
      label: "Redness",
      value: String(m.erythema?.redness_index ?? "—"),
      unit: " idx",
      numeric: m.erythema?.redness_index,
    },
  ];
}

/**
 * Parse + normalize completed analyses to one entry per sitting (newest wins),
 * sorted by sitting ascending. Rows are procedure-specific but uniformly shaped
 * so a single component can render acne and pigmentation.
 */
export function parseAnalyses(
  analyses: Analysis[],
  procedureKey: string
): ParsedAnalysis[] {
  const bySitting = new Map<number, ParsedAnalysis>();
  for (const a of analyses) {
    if (a.status !== "done" || bySitting.has(a.sitting)) continue; // newest-first per sitting
    try {
      const m = JSON.parse(a.metrics) as AnalysisMetrics;
      bySitting.set(a.sitting, {
        sitting: a.sitting,
        created_at: a.created_at,
        regionKind: a.region_kind ?? "full_face",
        grade: m.severity_grade,
        summary: m.summary,
        aiError: m.ai_error,
        rows: rowsFor(procedureKey, m),
      });
    } catch {
      /* skip unparseable rows */
    }
  }
  return [...bySitting.values()].sort((x, y) => x.sitting - y.sitting);
}
