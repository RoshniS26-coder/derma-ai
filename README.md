# Derma-AI (POC)

Before/after visualization + treatment tracking for Indian dermatologists.
Phase 1: **Botox/Brotox (AI simulation)**, **Acne** and **Pigmentation** (progress tracking). Later phases appear as coming-soon cards in the app.

See `CLAUDE.md` for locked decisions and hard rules.

## Run

Backend (FastAPI, port 8000):

```sh
cd backend
cp .env.example .env   # add your PAID Gemini API key
./run.sh
```

Frontend (Next.js PWA, port 3000 — proxies /api to the backend):

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 (Chrome/Safari on a tablet or laptop; camera needs localhost or HTTPS).

## Consultation flow (Botox)

1. Procedures → Botox → register patient → record photo/AI consent (DPDP).
2. Capture the "Before" photo.
3. "Analyze face & generate AI preview" — MediaPipe mesh + treatment zones shown to the patient; only the dashed green crop is uploaded.
4. One Nano Banana Pro generation (~20 s), then the intensity slider is instant and on-device.
5. Doctor check strip (brow-lock + skin-tone review) before showing the patient.
6. At the ~2-week follow-up, capture "Actual After" and compare with the slider.

## Tracking flow (Acne / Pigmentation)

Sitting stepper (1→2→3…), ghost-overlay aligned capture per sitting, timeline grid, and a first-vs-latest comparison slider.

## Notes

- Photos are re-encoded on ingest (EXIF/GPS stripped) and stored under `backend/storage/photos/` with UUID names; DB is SQLite at `backend/storage/derma.db`.
- `GEMINI_IMAGE_MODEL` defaults to `gemini-3-pro-image-preview` (Nano Banana Pro) — override in `backend/.env` if the model id changes.
- Simulation is blocked server-side for tracking-only procedures.
