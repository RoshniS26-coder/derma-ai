# Derma-AI

Before/after visualization + treatment-progress tracking software for Indian dermatologists.
POC (Phase 1) implements three procedures: **Botox ("Brotox") with AI simulation**, **Acne tracking**, **Pigmentation tracking**. All later-phase procedures appear in-app as "coming soon" catalog cards.

Full approved plan: `/Users/roshnisundrani/.claude/plans/i-am-building-it-eager-glacier.md`. Original research notes: `mydoc`.

## Locked decisions — do not re-litigate

| Decision | Choice |
|---|---|
| Platform | **Web app (responsive PWA)**, not iOS. Runs on clinic iPads/Android tablets. Capacitor wrap later if ever needed. |
| Simulation model | **Nano Banana Pro = Gemini 3 Pro Image** (`gemini-3-pro-image-preview` — verify current id) via user's paid Gemini API key. Accuracy over cost (~$0.134/img). Fallback: Nano Banana 2 (Gemini 3.1 Flash Image). Naming map: Nano Banana = 2.5 Flash Image; Nano Banana 2 = 3.1 Flash Image; **Nano Banana Pro = 3 Pro Image (chosen)**. |
| API backend | Gemini API key for POC, via **`google-genai` SDK** so switching to Vertex AI (Mumbai residency, zero-retention) is a config change. |
| Privacy | **Send only the MediaPipe-extracted crop (forehead + periorbital, ~25% margin) to Google — never the full face.** Strip EXIF/GPS. No names/IDs in API payloads — opaque UUIDs only. Full photos stay in clinic storage. |
| Watermark | **No burned-in watermark** on generated images. On-screen disclaimer: "AI simulation — not a guarantee of results." |
| Slider architecture | **One API call generates the 100% smoothed crop; the intensity slider is client-side canvas blending** (original ↔ smoothed within the region mask). Never call the API per slider position. |
| Compliance | India: **DPDP Act 2023** (not HIPAA). Explicit photo consent naming third-party AI processing. Mumbai-region hosting for production. |
| Architecture | "Procedure" is a **configurable entity** ({regions, photo protocol, sitting schedule, metrics, optional simulation module}) — new procedures should be config, not new code paths. |

## Hard rules for any session working here

1. **Never send patient photos to free-tier AI APIs** (free tier may train on data). Paid key only; stock/test images for development.
2. **Acne/pigmentation AI previews are "expected progress" illustrations, not predicted results** (user decision 2026-07-02, superseding the original tracking-only rule): one generation of the expected end-of-course result from the baseline photo, intermediate stages blended client-side, every AI frame labeled as an illustrative estimate with a not-a-guarantee disclaimer, always shown alongside the real-photo timeline. **Vitiligo remains tracking-only — never any AI-generated imagery.** Predictive simulation proper stays reserved for fast-predictable procedures (Botox now; fillers, laser hair removal later).
3. **Clinical rules live in code, not prompts** — e.g., the masculine brow-lock (no brow arching) is enforced via MediaPipe coordinates + post-generation landmark checks, not by trusting the model.
   - **AI skin analysis ≠ simulation.** Acne **and pigmentation** courses get a per-sitting AI analysis (`backend/app/analyze.py`, dispatched by `run_analysis(crop, procedure_key)`) that *measures the real photo* — it never generates imagery, so rule #2 does not apply to it. Design is a deliberate **hybrid**: colour metrics are computed **deterministically** from pixels (PIL-only) so they are reproducible across sittings — acne → erythema from CIELAB a\*; pigmentation → tone unevenness + dark-patch coverage from CIELAB L\* over **skin pixels only** (YCbCr skin filter keeps hair/background out of the variance). Qualitative **counts / affected-area / severity grade** come from **Gemini 3 Pro vision** (`gemini-3.1-pro-preview`, `temperature=0`, strict JSON; `gemini-2.5-pro` is a valid fallback — note `gemini-3-pro`/`gemini-3-pro-preview` are NOT valid generateContent ids), reported as **conservative ranges, never false-precision integers** (LLMs jitter on exact counts). All metrics are **lower-is-better** and shown with change-vs-baseline. It is an **assistive estimate, not a diagnosis** — always labelled as such. Gemini failure is non-fatal: the deterministic metrics still save, with an `ai_error` note. New procedures plug in via `_ANALYZERS` (backend) + `rowsFor()` (`frontend/lib/analysis.ts`). **Pigmentation only assesses tone DARKER than the patient's own base tone — never flags a naturally deep skin tone.**
   - **Cheek/zone fallback (analysis only).** Analysis does NOT require a full face. If MediaPipe detects no face on a captured sitting (e.g. a cheek close-up), the capture flow sends the whole EXIF-stripped image as the crop, tagged `region_kind='partial'` (vs `'full_face'`); the analyzers need no landmarks (they work on skin pixels). Each analysis row stores `region_kind`; the UI shows a "zone crop" chip, restricts change-vs-baseline to same-region sittings, and warns when a timeline mixes the two. The landmark gate is **kept** for all *simulation* (image-generation) paths — Botox especially — since brow-lock/zone targeting depend on it.
4. Every generated image gets a doctor-only side-by-side sanity view (skin-tone/identity drift check on Fitzpatrick IV–V skin) before the patient sees it.
5. Exemplar photos on coming-soon cards must be licensed/illustrative placeholders — never scraped patient photos.

## Tech stack

- **frontend/** — Next.js (App Router, TS, Tailwind) PWA. MediaPipe Tasks JS (`@mediapipe/tasks-vision` FaceLandmarker, 478 landmarks) runs in-browser. Camera via getUserMedia. Canvas for mesh overlay, ghost-overlay capture alignment, blend slider, crop/stitch.
- **backend/** — FastAPI (Python), SQLite for POC (every table carries `clinic_id` for future multi-tenancy), local file storage under `backend/storage/` (UUID filenames). `google-genai` SDK for Gemini calls. `GEMINI_API_KEY` in `backend/.env` (never commit). Model ids are env-overridable: `GEMINI_IMAGE_MODEL` (simulation, default `gemini-3-pro-image-preview`) and `GEMINI_TEXT_MODEL` (analysis, default `gemini-3.1-pro-preview`; `gemini-2.5-pro` works too).
  - `simulate.py` — image-generation (Botox/acne/pigmentation previews). `analyze.py` — per-sitting acne measurement (see hard rule #3). `POST /api/simulate` and `POST /api/analyze` both take **only the MediaPipe crop**, never the full photo; `analyses` table holds one row per analysed sitting.
- Run: `cd backend && ./run.sh` (port 8000) · `cd frontend && npm run dev` (port 3000, proxies `/api` to 8000).

## UI conventions (POC)

- Home = procedure catalog: active cards (Botox, Acne, Pigmentation) + coming-soon cards with description and exemplar placeholder.
- "How the AI works" screen after capture: MediaPipe face-mesh overlay + highlighted treatment zones — educational step before simulation.
- Multi-sitting procedures use a 1→2→3 sitting stepper; each sitting = standardized photo (ghost overlay of previous photo for alignment) + notes.
- Acne + pigmentation courses show an **AI skin analysis** card in the tracking view (`SkinAnalysis.tsx`, one generic component driven by `lib/analysis.ts`): the latest sitting's metric tiles (acne → lesion/comedone/mark ranges + redness; pigmentation → dark-patch count, affected area, tone unevenness + dark coverage) with a severity grade, change-vs-baseline arrows, and a per-sitting history table. Runs automatically on capture (baseline + every sitting); labelled "assistive estimate, not a diagnosis".
- Botox flow uses tabs: **Before | AI Simulation | Actual After**, comparison slider inside each pair.

## Procedure roadmap (catalog order)

- **Phase 2**: Laser hair removal (first — session tracker, India's highest-volume procedure) · Acne scar treatment (MNRF/subcision/CO2) · Hair loss/PRP/GFC
- **Phase 3**: Dermal fillers (reuses Botox simulation pipeline) · Medifacials/skin boosters · HIFU/RF tightening/thread lift
- **Phase 4**: Vitiligo (tracking only, never simulation) · Tattoo removal · Stretch marks/keloids · Mole/wart removal
