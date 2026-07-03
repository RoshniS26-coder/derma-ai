import io
import json
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel

from . import db
from .analyze import run_analysis
from .procedures import BY_KEY, PROCEDURES
from .simulate import MODEL, PROMPTS, run_simulation, strip_metadata

# Procedures that support per-sitting AI skin analysis (measurement of the real
# photo, distinct from generated previews).
ANALYSIS_PROCEDURES = {"acne", "pigmentation"}

PHOTO_DIR = Path(__file__).resolve().parent.parent / "storage" / "photos"

CONSENT_VERSION = "poc-v2"
CONSENT_TEXT = (
    "I consent to clinical photographs being taken for treatment documentation and "
    "before/after comparison. I understand that for AI previews, a cropped facial "
    "region of my photo (limited to the treatment area, with identifying metadata "
    "removed) is processed by Google's AI service, and that full photos are stored "
    "encrypted on the clinic's system in India. AI previews are illustrative "
    "estimates only — actual results vary by person and treatment adherence, and "
    "are not a guarantee. I may withdraw consent and request deletion of my photos "
    "at any time (DPDP Act 2023)."
)

app = FastAPI(title="Derma-AI POC")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup() -> None:
    db.init()
    PHOTO_DIR.mkdir(parents=True, exist_ok=True)


@app.get("/api/health")
def health():
    return {"ok": True, "model": MODEL}


# ---------- catalog ----------

@app.get("/api/procedures")
def list_procedures():
    return PROCEDURES


@app.get("/api/consent-text")
def consent_text():
    return {"version": CONSENT_VERSION, "text": CONSENT_TEXT}


# ---------- patients ----------

class PatientIn(BaseModel):
    name: str
    age: int | None = None
    gender: str | None = None
    phone: str | None = None


@app.post("/api/patients")
def create_patient(body: PatientIn):
    pid = db.new_id()
    db.execute(
        "INSERT INTO patients (id, clinic_id, name, age, gender, phone, created_at) "
        "VALUES (?, 1, ?, ?, ?, ?, ?)",
        (pid, body.name, body.age, body.gender, body.phone, db.now()),
    )
    return db.row("SELECT * FROM patients WHERE id = ?", (pid,))


@app.get("/api/patients")
def list_patients(procedure: str | None = None):
    # ?procedure=<key> narrows to patients who have a course of that procedure
    # (used by the procedure-specific views); no param = the full master list.
    if procedure:
        return db.rows(
            "SELECT DISTINCT p.* FROM patients p "
            "JOIN courses c ON c.patient_id = p.id "
            "WHERE c.procedure_key = ? ORDER BY p.created_at DESC",
            (procedure,),
        )
    return db.rows("SELECT * FROM patients ORDER BY created_at DESC")


@app.get("/api/patients/{patient_id}")
def get_patient(patient_id: str):
    patient = db.row("SELECT * FROM patients WHERE id = ?", (patient_id,))
    if not patient:
        raise HTTPException(404, "Patient not found")
    patient["consents"] = db.rows(
        "SELECT * FROM consents WHERE patient_id = ?", (patient_id,)
    )
    patient["courses"] = db.rows(
        "SELECT * FROM courses WHERE patient_id = ? ORDER BY created_at DESC",
        (patient_id,),
    )
    return patient


class ConsentIn(BaseModel):
    signed_by: str


@app.post("/api/patients/{patient_id}/consent")
def sign_consent(patient_id: str, body: ConsentIn):
    if not db.row("SELECT id FROM patients WHERE id = ?", (patient_id,)):
        raise HTTPException(404, "Patient not found")
    cid = db.new_id()
    db.execute(
        "INSERT INTO consents (id, clinic_id, patient_id, signed_by, text_version, signed_at) "
        "VALUES (?, 1, ?, ?, ?, ?)",
        (cid, patient_id, body.signed_by, CONSENT_VERSION, db.now()),
    )
    return db.row("SELECT * FROM consents WHERE id = ?", (cid,))


# ---------- courses ----------

class CourseIn(BaseModel):
    patient_id: str
    procedure_key: str
    planned_sittings: int | None = None


@app.post("/api/courses")
def create_course(body: CourseIn):
    proc = BY_KEY.get(body.procedure_key)
    if not proc:
        raise HTTPException(400, f"Unknown procedure: {body.procedure_key}")
    if not proc["active"]:
        raise HTTPException(400, f"{proc['name']} is not available in the POC yet")
    if not db.row("SELECT id FROM patients WHERE id = ?", (body.patient_id,)):
        raise HTTPException(404, "Patient not found")
    if not db.rows("SELECT id FROM consents WHERE patient_id = ?", (body.patient_id,)):
        raise HTTPException(400, "Patient has not signed the photo consent yet")
    cid = db.new_id()
    db.execute(
        "INSERT INTO courses (id, clinic_id, patient_id, procedure_key, planned_sittings, created_at) "
        "VALUES (?, 1, ?, ?, ?, ?)",
        (cid, body.patient_id, body.procedure_key,
         body.planned_sittings or proc["default_sittings"], db.now()),
    )
    return db.row("SELECT * FROM courses WHERE id = ?", (cid,))


@app.get("/api/courses/{course_id}")
def get_course(course_id: str):
    course = db.row("SELECT * FROM courses WHERE id = ?", (course_id,))
    if not course:
        raise HTTPException(404, "Course not found")
    course["procedure"] = BY_KEY[course["procedure_key"]]
    course["patient"] = db.row(
        "SELECT * FROM patients WHERE id = ?", (course["patient_id"],)
    )
    course["photos"] = db.rows(
        "SELECT * FROM photos WHERE course_id = ? ORDER BY sitting, created_at",
        (course_id,),
    )
    course["simulations"] = db.rows(
        "SELECT * FROM simulations WHERE course_id = ? ORDER BY created_at DESC",
        (course_id,),
    )
    # One analysis per sitting; newest first so the latest per sitting wins.
    course["analyses"] = db.rows(
        "SELECT * FROM analyses WHERE course_id = ? ORDER BY sitting, created_at DESC",
        (course_id,),
    )
    return course


def _purge_course(course_id: str) -> None:
    """Delete a course and everything under it. Removes the photo files first
    (rows are the index into storage), then dependent rows child-first so
    foreign keys stay satisfied. Caller checks existence."""
    for photo in db.rows("SELECT id FROM photos WHERE course_id = ?", (course_id,)):
        (PHOTO_DIR / f"{photo['id']}.jpg").unlink(missing_ok=True)
    db.execute("DELETE FROM analyses WHERE course_id = ?", (course_id,))
    db.execute("DELETE FROM simulations WHERE course_id = ?", (course_id,))
    db.execute("DELETE FROM photos WHERE course_id = ?", (course_id,))
    db.execute("DELETE FROM courses WHERE id = ?", (course_id,))


@app.delete("/api/courses/{course_id}")
def delete_course(course_id: str):
    if not db.row("SELECT id FROM courses WHERE id = ?", (course_id,)):
        raise HTTPException(404, "Course not found")
    _purge_course(course_id)
    return {"ok": True, "deleted": course_id}


@app.delete("/api/patients/{patient_id}")
def delete_patient(patient_id: str):
    if not db.row("SELECT id FROM patients WHERE id = ?", (patient_id,)):
        raise HTTPException(404, "Patient not found")
    # Purge every course (photos/files/sims/analyses), then consents, then patient.
    for course in db.rows("SELECT id FROM courses WHERE patient_id = ?", (patient_id,)):
        _purge_course(course["id"])
    db.execute("DELETE FROM consents WHERE patient_id = ?", (patient_id,))
    db.execute("DELETE FROM patients WHERE id = ?", (patient_id,))
    return {"ok": True, "deleted": patient_id}


# ---------- photos ----------

def save_photo(course_id: str, sitting: int, kind: str, image_bytes: bytes,
               notes: str | None = None) -> dict:
    photo_id = db.new_id()
    clean = strip_metadata(image_bytes)  # EXIF/GPS dropped at ingest, always
    (PHOTO_DIR / f"{photo_id}.jpg").write_bytes(clean)
    db.execute(
        "INSERT INTO photos (id, clinic_id, course_id, sitting, kind, notes, created_at) "
        "VALUES (?, 1, ?, ?, ?, ?, ?)",
        (photo_id, course_id, sitting, kind, notes, db.now()),
    )
    return db.row("SELECT * FROM photos WHERE id = ?", (photo_id,))


@app.post("/api/photos")
async def upload_photo(
    course_id: str = Form(...),
    sitting: int = Form(0),
    kind: str = Form("sitting"),
    notes: str = Form(None),
    file: UploadFile = File(...),
):
    if not db.row("SELECT id FROM courses WHERE id = ?", (course_id,)):
        raise HTTPException(404, "Course not found")
    if kind not in ("before", "after", "sitting"):
        raise HTTPException(400, "kind must be before | after | sitting")
    return save_photo(course_id, sitting, kind, await file.read(), notes)


@app.get("/api/photos/{photo_id}/file")
def photo_file(photo_id: str):
    path = PHOTO_DIR / f"{photo_id}.jpg"
    if not path.exists():
        raise HTTPException(404, "Photo not found")
    return FileResponse(path, media_type="image/jpeg")


# ---------- simulation ----------

@app.post("/api/simulate")
async def simulate(
    course_id: str = Form(...),
    source_photo_id: str = Form(...),
    region: str = Form(...),  # JSON {x,y,w,h} of the crop within the source photo
    crop: UploadFile = File(...),  # the MediaPipe-extracted crop — never the full face
):
    course = db.row("SELECT * FROM courses WHERE id = ?", (course_id,))
    if not course:
        raise HTTPException(404, "Course not found")
    if course["procedure_key"] not in PROMPTS:
        raise HTTPException(400, "No AI preview is available for this procedure")
    try:
        json.loads(region)
    except ValueError:
        raise HTTPException(400, "region must be JSON {x,y,w,h}")

    crop_bytes = await crop.read()
    sim_id = db.new_id()
    try:
        result_bytes = run_simulation(crop_bytes, course["procedure_key"])
        # Normalize whatever the model returns to JPEG for storage/serving.
        img = Image.open(io.BytesIO(result_bytes)).convert("RGB")
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=95)
        result_photo = save_photo(
            course_id, 0, "simulation", out.getvalue(), notes="AI-generated crop"
        )
        db.execute(
            "INSERT INTO simulations (id, clinic_id, course_id, source_photo_id, "
            "result_photo_id, region, model, status, created_at) "
            "VALUES (?, 1, ?, ?, ?, ?, ?, 'done', ?)",
            (sim_id, course_id, source_photo_id, result_photo["id"], region,
             MODEL, db.now()),
        )
    except RuntimeError as exc:
        db.execute(
            "INSERT INTO simulations (id, clinic_id, course_id, source_photo_id, "
            "region, model, status, error, created_at) "
            "VALUES (?, 1, ?, ?, ?, ?, 'failed', ?, ?)",
            (sim_id, course_id, source_photo_id, region, MODEL, str(exc), db.now()),
        )
        raise HTTPException(502, str(exc))

    return db.row("SELECT * FROM simulations WHERE id = ?", (sim_id,))


# ---------- AI skin analysis (acne) ----------

@app.post("/api/analyze")
async def analyze(
    course_id: str = Form(...),
    photo_id: str = Form(...),
    sitting: int = Form(0),
    # full_face: MediaPipe face crop. partial: a cheek/zone close-up where no
    # full face was detected — analysed as-is (already just facial skin).
    region_kind: str = Form("full_face"),
    crop: UploadFile = File(...),  # facial-skin crop — never the full frame/body
):
    course = db.row("SELECT * FROM courses WHERE id = ?", (course_id,))
    if not course:
        raise HTTPException(404, "Course not found")
    if course["procedure_key"] not in ANALYSIS_PROCEDURES:
        raise HTTPException(400, "AI skin analysis is not available for this procedure")
    if region_kind not in ("full_face", "partial"):
        raise HTTPException(400, "region_kind must be full_face | partial")
    if not db.row("SELECT id FROM photos WHERE id = ?", (photo_id,)):
        raise HTTPException(404, "Photo not found")

    crop_bytes = await crop.read()
    analysis_id = db.new_id()
    try:
        metrics, model_used = run_analysis(crop_bytes, course["procedure_key"])
    except Exception as exc:  # deterministic step failed (e.g. unreadable crop)
        db.execute(
            "INSERT INTO analyses (id, clinic_id, course_id, photo_id, sitting, "
            "metrics, region_kind, status, error, created_at) "
            "VALUES (?, 1, ?, ?, ?, '{}', ?, 'failed', ?, ?)",
            (analysis_id, course_id, photo_id, sitting, region_kind,
             str(exc), db.now()),
        )
        raise HTTPException(502, str(exc))

    db.execute(
        "INSERT INTO analyses (id, clinic_id, course_id, photo_id, sitting, "
        "metrics, model, region_kind, status, created_at) "
        "VALUES (?, 1, ?, ?, ?, ?, ?, ?, 'done', ?)",
        (analysis_id, course_id, photo_id, sitting,
         json.dumps(metrics), model_used, region_kind, db.now()),
    )
    return db.row("SELECT * FROM analyses WHERE id = ?", (analysis_id,))
