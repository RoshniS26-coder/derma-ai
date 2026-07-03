"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import CompareSlider from "@/components/CompareSlider";
import ProgressSequence from "@/components/ProgressSequence";
import SimulationViewer from "@/components/SimulationViewer";
import SkinAnalysis from "@/components/SkinAnalysis";
import Stepper from "@/components/Stepper";
import { api, photoUrl, type Course, type Photo } from "@/lib/api";
import { ANALYSIS_PROCEDURES } from "@/lib/analysis";

export default function CoursePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [course, setCourse] = useState<Course | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(
    () => api.get<Course>(`/courses/${id}`).then(setCourse).catch((e) => setError(e.message)),
    [id]
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!course) return <p className="text-slate-500">{error ?? "Loading…"}</p>;

  const deleteCourse = async () => {
    setDeleting(true);
    try {
      await api.del(`/courses/${course.id}`);
      router.push(`/patients/${course.patient_id}`);
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{course.procedure?.name}</h1>
          <p className="text-sm text-slate-500">
            Patient:{" "}
            <Link href={`/patients/${course.patient_id}`} className="text-sky-700 hover:underline">
              {course.patient?.name}
            </Link>
          </p>
        </div>
        {confirming ? (
          <span className="flex shrink-0 items-center gap-1">
            <button
              onClick={deleteCourse}
              disabled={deleting}
              className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {deleting ? "Deleting…" : "Confirm delete"}
            </button>
            <button
              onClick={() => setConfirming(false)}
              disabled={deleting}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100"
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            onClick={() => setConfirming(true)}
            className="shrink-0 rounded-md border border-slate-200 px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50"
          >
            🗑 Delete course
          </button>
        )}
      </div>
      {error && <p className="text-sm text-amber-700">{error}</p>}
      {course.procedure?.mode === "simulation" ? (
        <BotoxView course={course} />
      ) : (
        <TrackingView course={course} />
      )}
    </div>
  );
}

/* ---------------- Botox: Before | AI Simulation | Actual After ---------------- */

function BotoxView({ course }: { course: Course }) {
  const router = useRouter();
  const [tab, setTab] = useState<"before" | "simulation" | "after">("before");

  const photos = course.photos ?? [];
  const before = photos.filter((p) => p.kind === "before").at(-1);
  const after = photos.filter((p) => p.kind === "after").at(-1);
  const simulation = (course.simulations ?? []).find((s) => s.status === "done");

  const tabs = [
    { key: "before", label: "Before" },
    { key: "simulation", label: "AI Simulation" },
    { key: "after", label: "Actual After" },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-sky-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "before" && (
        <PhotoOrCapture
          photo={before}
          courseId={course.id}
          kind="before"
          hint="Baseline photo — face straight to camera, even lighting."
        />
      )}

      {tab === "simulation" &&
        (!before ? (
          <Empty text="Capture the ‘Before’ photo first — the simulation runs on it." />
        ) : simulation ? (
          <SimulationViewer
            simulation={simulation}
            sourcePhotoId={simulation.source_photo_id}
            onRegenerate={() => router.push(`/course/${course.id}/simulate`)}
          />
        ) : (
          <div className="space-y-3">
            <Empty text="No simulation yet." />
            <Link
              href={`/course/${course.id}/simulate`}
              className="inline-block rounded-lg bg-violet-600 px-5 py-2 font-semibold text-white hover:bg-violet-500"
            >
              ✨ Analyze face & generate AI preview
            </Link>
          </div>
        ))}

      {tab === "after" && (
        <div className="space-y-4">
          <PhotoOrCapture
            photo={after}
            courseId={course.id}
            kind="after"
            ghostId={before?.id}
            hint="Capture ~2 weeks post-treatment, aligned to the ghost of the ‘Before’ photo."
          />
          {before && after && (
            <>
              <h3 className="font-semibold">Real result</h3>
              <CompareSlider
                beforeSrc={photoUrl(before.id)}
                afterSrc={photoUrl(after.id)}
                beforeLabel="Before"
                afterLabel="Actual after"
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Tracking: sittings stepper + timeline ---------------- */

function TrackingView({ course }: { course: Course }) {
  const router = useRouter();
  const photos = (course.photos ?? []).filter((p) => p.kind === "sitting");
  const doneSittings = photos.length ? Math.max(...photos.map((p) => p.sitting)) : 0;
  const next = Math.min(doneSittings + 1, course.planned_sittings);
  const last = photos.at(-1);
  const first = photos[0];
  const simulation = (course.simulations ?? []).find((s) => s.status === "done");

  return (
    <div className="space-y-6">
      <Stepper total={course.planned_sittings} done={doneSittings} />

      <Link
        href={`/course/${course.id}/capture?kind=sitting&sitting=${next}${
          last ? `&ghost=${last.id}` : ""
        }`}
        className="inline-block rounded-lg bg-sky-600 px-5 py-2 font-semibold text-white hover:bg-sky-500"
      >
        📷 Capture sitting {next}
      </Link>

      {ANALYSIS_PROCEDURES.has(course.procedure_key) &&
        (course.analyses ?? []).length > 0 && (
          <SkinAnalysis
            analyses={course.analyses ?? []}
            procedureKey={course.procedure_key}
          />
        )}

      <div>
        <h3 className="mb-2 font-semibold">AI expected progress</h3>
        {simulation ? (
          <ProgressSequence
            simulation={simulation}
            sourcePhotoId={simulation.source_photo_id}
            onRegenerate={() => router.push(`/course/${course.id}/simulate`)}
          />
        ) : first ? (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">
              Generate an AI-illustrated preview of how the treatment journey is
              expected to look, from the baseline photo.
            </p>
            <Link
              href={`/course/${course.id}/simulate`}
              className="inline-block rounded-lg bg-violet-600 px-5 py-2 font-semibold text-white hover:bg-violet-500"
            >
              ✨ Generate expected-progress preview
            </Link>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            Capture sitting 1 first — the AI preview is generated from the baseline photo.
          </p>
        )}
      </div>

      {first && last && first.id !== last.id && (
        <div>
          <h3 className="mb-2 font-semibold">
            Progress: sitting {first.sitting} → sitting {last.sitting}
          </h3>
          <CompareSlider
            beforeSrc={photoUrl(first.id)}
            afterSrc={photoUrl(last.id)}
            beforeLabel={`Sitting ${first.sitting}`}
            afterLabel={`Sitting ${last.sitting}`}
          />
        </div>
      )}

      <div>
        <h3 className="mb-2 font-semibold">Actual progress — real photos</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p) => (
            <figure key={p.id} className="rounded-lg border border-slate-200 bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl(p.id)} alt={`Sitting ${p.sitting}`} className="rounded" />
              <figcaption className="mt-1 text-xs text-slate-500">
                Sitting {p.sitting} · {new Date(p.created_at).toLocaleDateString()}
              </figcaption>
            </figure>
          ))}
          {!photos.length && (
            <p className="col-span-full text-sm text-slate-500">
              No photos yet — capture sitting 1 to start the timeline.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- shared bits ---------------- */

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
      {text}
    </p>
  );
}

function PhotoOrCapture({
  photo,
  courseId,
  kind,
  ghostId,
  hint,
}: {
  photo?: Photo;
  courseId: string;
  kind: string;
  ghostId?: string;
  hint: string;
}) {
  return photo ? (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photoUrl(photo.id)}
        alt={kind}
        className="w-full rounded-lg border border-slate-300"
      />
      <p className="mt-1 text-xs text-slate-500">
        Taken {new Date(photo.created_at).toLocaleString()} ·{" "}
        <Link
          href={`/course/${courseId}/capture?kind=${kind}${ghostId ? `&ghost=${ghostId}` : ""}`}
          className="text-sky-700 hover:underline"
        >
          retake
        </Link>
      </p>
    </div>
  ) : (
    <div className="space-y-3">
      <Empty text={hint} />
      <Link
        href={`/course/${courseId}/capture?kind=${kind}${ghostId ? `&ghost=${ghostId}` : ""}`}
        className="inline-block rounded-lg bg-sky-600 px-5 py-2 font-semibold text-white hover:bg-sky-500"
      >
        📷 Capture “{kind}” photo
      </Link>
    </div>
  );
}
