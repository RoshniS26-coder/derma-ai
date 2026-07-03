"use client";

/** 1→2→3… sitting progress bar for multi-session procedures. */
export default function Stepper({
  total,
  done,
}: {
  total: number;
  done: number;
}) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const complete = n <= done;
        const current = n === done + 1;
        return (
          <div key={n} className="flex items-center">
            {i > 0 && (
              <div
                className={`h-0.5 w-6 ${complete ? "bg-sky-600" : "bg-slate-300"}`}
              />
            )}
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${
                complete
                  ? "bg-sky-600 text-white"
                  : current
                    ? "border-2 border-sky-600 text-sky-700"
                    : "border border-slate-300 text-slate-500"
              }`}
              title={`Sitting ${n}`}
            >
              {n}
            </div>
          </div>
        );
      })}
      <span className="ml-3 text-sm text-slate-600">
        {done}/{total} sittings
      </span>
    </div>
  );
}
