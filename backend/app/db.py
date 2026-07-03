"""SQLite data layer. Every table carries clinic_id so multi-tenancy is a
config change later, not a schema migration (locked decision, see CLAUDE.md)."""

import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "storage" / "derma.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS clinics (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY,
    clinic_id INTEGER NOT NULL DEFAULT 1,
    name TEXT NOT NULL,
    age INTEGER,
    gender TEXT,
    phone TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consents (
    id TEXT PRIMARY KEY,
    clinic_id INTEGER NOT NULL DEFAULT 1,
    patient_id TEXT NOT NULL REFERENCES patients(id),
    signed_by TEXT NOT NULL,
    text_version TEXT NOT NULL,
    signed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    clinic_id INTEGER NOT NULL DEFAULT 1,
    patient_id TEXT NOT NULL REFERENCES patients(id),
    procedure_key TEXT NOT NULL,
    planned_sittings INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    clinic_id INTEGER NOT NULL DEFAULT 1,
    course_id TEXT NOT NULL REFERENCES courses(id),
    sitting INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL, -- before | after | sitting | simulation
    notes TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS simulations (
    id TEXT PRIMARY KEY,
    clinic_id INTEGER NOT NULL DEFAULT 1,
    course_id TEXT NOT NULL REFERENCES courses(id),
    source_photo_id TEXT NOT NULL REFERENCES photos(id),
    result_photo_id TEXT REFERENCES photos(id),
    region TEXT, -- JSON: crop box in source-photo pixels {x,y,w,h}
    model TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'done', -- done | failed
    error TEXT,
    created_at TEXT NOT NULL
);

-- Per-sitting AI skin analysis (acne): deterministic erythema metrics computed
-- locally + lesion/mark counts from Gemini 3 Pro vision. One row per analysed
-- photo (baseline sitting 1 and every subsequent sitting).
CREATE TABLE IF NOT EXISTS analyses (
    id TEXT PRIMARY KEY,
    clinic_id INTEGER NOT NULL DEFAULT 1,
    course_id TEXT NOT NULL REFERENCES courses(id),
    photo_id TEXT NOT NULL REFERENCES photos(id),
    sitting INTEGER NOT NULL DEFAULT 0,
    metrics TEXT NOT NULL, -- JSON blob: erythema + lesion/mark counts + grade
    model TEXT,            -- vision model used for lesion counting (null if CV-only)
    region_kind TEXT NOT NULL DEFAULT 'full_face', -- full_face | partial (cheek/zone crop)
    status TEXT NOT NULL DEFAULT 'done', -- done | failed
    error TEXT,
    created_at TEXT NOT NULL
);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return uuid.uuid4().hex


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init() -> None:
    with connect() as conn:
        conn.executescript(SCHEMA)
        conn.execute(
            "INSERT OR IGNORE INTO clinics (id, name) VALUES (1, 'Pilot Clinic')"
        )
        _migrate(conn)


def _migrate(conn: sqlite3.Connection) -> None:
    """Additive column migrations for DBs created before a column existed
    (CREATE TABLE IF NOT EXISTS never alters an existing table)."""
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(analyses)")}
    if "region_kind" not in cols:
        conn.execute(
            "ALTER TABLE analyses ADD COLUMN region_kind TEXT NOT NULL "
            "DEFAULT 'full_face'"
        )


def rows(query: str, params: tuple = ()) -> list[dict]:
    with connect() as conn:
        return [dict(r) for r in conn.execute(query, params).fetchall()]


def row(query: str, params: tuple = ()) -> dict | None:
    result = rows(query, params)
    return result[0] if result else None


def execute(query: str, params: tuple = ()) -> None:
    with connect() as conn:
        conn.execute(query, params)
