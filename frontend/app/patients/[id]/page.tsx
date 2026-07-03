"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { api, type Course, type Patient, type Procedure } from "@/lib/api";

function PatientDetailInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const preselect = useSearchParams().get("procedure");

  const [patient, setPatient] = useState<Patient | null>(null);
  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [consentText, setConsentText] = useState("");
  const [signedBy, setSignedBy] = useState("");
  const [chosen, setChosen] = useState(preselect ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refresh = useCallback(
    () => api.get<Patient>(`/patients/${id}`).then(setPatient).catch((e) => setError(e.message)),
    [id]
  );

  useEffect(() => {
    refresh();
    api.get<Procedure[]>("/procedures").then(setProcedures);
    api.get<{ text: string }>("/consent-text").then((c) => setConsentText(c.text));
  }, [refresh]);

  if (!patient) return <p className="text-slate-500">{error ?? "Loading…"}</p>;

  const hasConsent = (patient.consents?.length ?? 0) > 0;
  const active = procedures.filter((p) => p.active);

  const signConsent = async () => {
    if (!signedBy.trim()) return;
    await api.post(`/patients/${id}/consent`, { signed_by: signedBy.trim() });
    refresh();
  };

  const deleteCourse = async (courseId: string) => {
    setDeletingId(courseId);
    setError(null);
    try {
      await api.del(`/courses/${courseId}`);
      setConfirmingId(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const startCourse = async () => {
    if (!chosen) return;
    try {
      const course = await api.post<Course>("/courses", {
        patient_id: id,
        procedure_key: chosen,
      });
      router.push(`/course/${course.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{patient.name}</h1>
        <p className="text-sm text-slate-500">
          {[patient.age && `${patient.age} years`, patient.gender, patient.phone]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {error && <p className="text-sm text-amber-700">{error}</p>}

      {!hasConsent ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h2 className="font-semibold text-amber-800">Photo & AI consent required</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{consentText}</p>
          <div className="mt-3 flex gap-2">
            <input
              placeholder="Patient signs by typing full name"
              value={signedBy}
              onChange={(e) => setSignedBy(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <button
              onClick={signConsent}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500"
            >
              Record consent
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-emerald-700">
          ✓ Consent on file ({patient.consents![0].text_version}, signed by{" "}
          {patient.consents![0].signed_by})
        </p>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Start a treatment course</h2>
        <div className="flex flex-wrap gap-2">
          <select
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Select procedure…</option>
            {active.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} ({p.mode === "simulation" ? "AI preview" : "tracking"})
              </option>
            ))}
          </select>
          <button
            onClick={startCourse}
            disabled={!hasConsent || !chosen}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            title={hasConsent ? "" : "Consent required first"}
          >
            Start course
          </button>
        </div>
      </div>

      <div>
        <h2 className="mb-2 font-semibold">Courses</h2>
        <ul className="space-y-2">
          {(patient.courses ?? []).map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white pr-2 hover:bg-slate-50"
            >
              <Link
                href={`/course/${c.id}`}
                className="flex flex-1 items-center justify-between px-4 py-3"
              >
                <span className="font-medium">{c.procedure_key}</span>
                <span className="text-sm text-slate-500">
                  started {new Date(c.created_at).toLocaleDateString()} →
                </span>
              </Link>
              {confirmingId === c.id ? (
                <span className="flex items-center gap-1">
                  <button
                    onClick={() => deleteCourse(c.id)}
                    disabled={deletingId === c.id}
                    className="rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    {deletingId === c.id ? "Deleting…" : "Confirm delete"}
                  </button>
                  <button
                    onClick={() => setConfirmingId(null)}
                    disabled={deletingId === c.id}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmingId(c.id)}
                  title="Delete course"
                  className="rounded-md border border-slate-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                >
                  🗑 Delete
                </button>
              )}
            </li>
          ))}
          {!(patient.courses ?? []).length && (
            <li className="text-sm text-slate-500">No courses yet.</li>
          )}
        </ul>
      </div>
    </div>
  );
}

export default function PatientDetailPage() {
  return (
    <Suspense>
      <PatientDetailInner />
    </Suspense>
  );
}
