"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, type Patient, type Procedure } from "@/lib/api";

function PatientsInner() {
  const params = useSearchParams();
  const router = useRouter();
  const procedure = params.get("procedure");
  const [patients, setPatients] = useState<Patient[]>([]);
  const [procName, setProcName] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", age: "", gender: "male", phone: "" });
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // With a procedure selected, list only its patients; otherwise the full list.
  const refresh = () =>
    api
      .get<Patient[]>(`/patients${procedure ? `?procedure=${procedure}` : ""}`)
      .then(setPatients)
      .catch((e) => setError(e.message));
  useEffect(() => {
    refresh();
    if (procedure) {
      api
        .get<Procedure[]>("/procedures")
        .then((ps) => setProcName(ps.find((p) => p.key === procedure)?.name ?? procedure));
    } else {
      setProcName(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [procedure]);

  const create = async () => {
    if (!form.name.trim()) return;
    try {
      const patient = await api.post<Patient>("/patients", {
        name: form.name.trim(),
        age: form.age ? Number(form.age) : null,
        gender: form.gender,
        phone: form.phone || null,
      });
      setForm({ name: "", age: "", gender: "male", phone: "" });
      // A new patient has no course yet, so it wouldn't show in a procedure-
      // filtered list — send the doctor straight to start the selected course.
      if (procedure) {
        router.push(`/patients/${patient.id}?procedure=${procedure}`);
      } else {
        refresh();
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const deletePatient = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.del(`/patients/${id}`);
      setConfirmingId(null);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const detailHref = (id: string) =>
    procedure ? `/patients/${id}?procedure=${procedure}` : `/patients/${id}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {procedure ? `${procName ?? procedure} patients` : "All patients"}
        </h1>
        {procedure && (
          <Link href="/patients" className="text-sm text-sky-700 hover:underline">
            View all patients →
          </Link>
        )}
      </div>
      {procedure && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
          Showing patients with a <b>{procName ?? procedure}</b> course. Register a
          new patient below to start one.
        </p>
      )}
      {error && <p className="text-sm text-amber-700">{error}</p>}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">
          {procedure ? `Register patient & start ${procName ?? procedure}` : "Register new patient"}
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            placeholder="Full name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="flex-1 min-w-40 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <input
            placeholder="Age"
            type="number"
            value={form.age}
            onChange={(e) => setForm({ ...form, age: e.target.value })}
            className="w-20 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <select
            value={form.gender}
            onChange={(e) => setForm({ ...form, gender: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
          <input
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <button
            onClick={create}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            Add patient
          </button>
        </div>
      </div>

      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {patients.map((p) => (
          <li key={p.id} className="flex items-center gap-2 pr-2 hover:bg-slate-50">
            <Link href={detailHref(p.id)} className="flex flex-1 items-center gap-4 px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-300 text-sm font-semibold">
                {p.name[0]?.toUpperCase()}
              </span>
              <span className="font-medium">{p.name}</span>
              <span className="text-sm text-slate-500">
                {[p.age && `${p.age}y`, p.gender].filter(Boolean).join(" · ")}
              </span>
              <span className="ml-auto text-slate-500">→</span>
            </Link>
            {/* Delete lives on the master All-patients tab only — it removes the
                whole patient, not just one procedure's course. */}
            {!procedure &&
              (confirmingId === p.id ? (
                <span className="flex items-center gap-1">
                  <button
                    onClick={() => deletePatient(p.id)}
                    disabled={deletingId === p.id}
                    className="rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    {deletingId === p.id ? "Deleting…" : "Confirm delete"}
                  </button>
                  <button
                    onClick={() => setConfirmingId(null)}
                    disabled={deletingId === p.id}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setConfirmingId(p.id)}
                  title="Delete patient and all their courses"
                  className="rounded-md border border-slate-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                >
                  🗑 Delete
                </button>
              ))}
          </li>
        ))}
        {!patients.length && (
          <li className="px-4 py-6 text-sm text-slate-500">
            {procedure
              ? `No ${procName ?? procedure} patients yet — register one above to start a course.`
              : "No patients yet — register the first one above."}
          </li>
        )}
      </ul>
    </div>
  );
}

export default function PatientsPage() {
  return (
    <Suspense>
      <PatientsInner />
    </Suspense>
  );
}
