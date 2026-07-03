export type Procedure = {
  key: string;
  name: string;
  phase: number;
  active: boolean;
  mode: "simulation" | "tracking";
  regions: string[];
  default_sittings: number;
  blurb: string;
};

export type Patient = {
  id: string;
  name: string;
  age: number | null;
  gender: string | null;
  phone: string | null;
  created_at: string;
  consents?: Consent[];
  courses?: Course[];
};

export type Consent = {
  id: string;
  patient_id: string;
  signed_by: string;
  text_version: string;
  signed_at: string;
};

export type Photo = {
  id: string;
  course_id: string;
  sitting: number;
  kind: "before" | "after" | "sitting" | "simulation";
  notes: string | null;
  created_at: string;
};

export type Simulation = {
  id: string;
  course_id: string;
  source_photo_id: string;
  result_photo_id: string | null;
  region: string; // JSON {x,y,w,h}
  model: string;
  status: "done" | "failed";
  error: string | null;
  created_at: string;
};

/** Per-sitting AI skin analysis (acne). `metrics` is a JSON string of AnalysisMetrics. */
export type Analysis = {
  id: string;
  course_id: string;
  photo_id: string;
  sitting: number;
  metrics: string; // JSON -> AnalysisMetrics
  model: string | null;
  region_kind: "full_face" | "partial";
  status: "done" | "failed";
  error: string | null;
  created_at: string;
};

export type AnalysisMetrics = {
  // acne (deterministic + AI)
  erythema?: { redness_index: number; redness_area_pct: number };
  counts?: {
    inflammatory: [number, number];
    comedones: [number, number];
    marks: [number, number];
  };
  // pigmentation (deterministic + AI)
  pigmentation?: { unevenness_index: number; darkness_area_pct: number };
  patches?: { dark_patches: [number, number] };
  affected_area_pct?: [number, number];
  // shared
  severity_grade?: string;
  summary?: string;
  ai_error?: string;
};

export type Course = {
  id: string;
  patient_id: string;
  procedure_key: string;
  planned_sittings: number;
  status: string;
  created_at: string;
  procedure?: Procedure;
  patient?: Patient;
  photos?: Photo[];
  simulations?: Simulation[];
  analyses?: Analysis[];
};

export type Region = { x: number; y: number; w: number; h: number };

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {
      /* keep statusText */
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  get: <T>(path: string) => fetch(`/api${path}`).then((r) => handle<T>(r)),
  post: <T>(path: string, body: unknown) =>
    fetch(`/api${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => handle<T>(r)),
  postForm: <T>(path: string, form: FormData) =>
    fetch(`/api${path}`, { method: "POST", body: form }).then((r) =>
      handle<T>(r)
    ),
  del: <T>(path: string) =>
    fetch(`/api${path}`, { method: "DELETE" }).then((r) => handle<T>(r)),
};

export const photoUrl = (id: string) => `/api/photos/${id}/file`;
