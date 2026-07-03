"""AI skin analysis for acne + pigmentation courses — measurement of the ACTUAL photo.

This is deliberately separate from simulate.py: simulate.py *generates imagery*
(an illustrative estimate, hard rule #2). This module *measures* the real crop
and returns numbers used to quantify progress across sittings. It is an assistive
estimate for the doctor, NOT a diagnosis.

Design (see the conversation that specced this):
- Colour metrics are computed DETERMINISTICALLY from pixels (no LLM), so they are
  reproducible run-to-run and across sittings — the whole point of tracking. The
  LLM is weak at exact counting/measuring and jitters between runs; classic colour
  analysis does not.
    - acne → erythema (redness) from the CIELAB a* channel.
    - pigmentation → tone unevenness + dark-patch coverage from CIELAB L*, over
      skin pixels only (a YCbCr skin filter drops hair/background so the variance
      metric is not dominated by them).
- Qualitative COUNTS / area / grade come from Gemini 3 Pro vision (temperature 0,
  strict JSON schema), reported as conservative BANDS ("~10–15"), never
  false-precision integers.

Privacy contract is identical to simulate.py: the input is already the MediaPipe
face crop (no full photo, no background beyond margin), re-encoded to drop
EXIF/GPS, and carries no patient identifiers.
"""

import io
import json
import math
import os

from PIL import Image, ImageStat

from .simulate import strip_metadata

# Vision model for counting. A TEXT/vision model (image-in → JSON-out), NOT the
# image-generation model — Nano Banana Pro cannot return structured analysis.
TEXT_MODEL = os.environ.get("GEMINI_TEXT_MODEL", "gemini-3.1-pro-preview")

# a* (CIELAB green→red axis) is centred at 128 in PIL's 8-bit LAB. Above 128 =
# redder. This threshold marks a pixel as "notably red" relative to neutral skin
# for the erythema-area metric; tuned for the facial crop, not a clinical device.
_REDNESS_A_THRESHOLD = 140

_ACNE_SCHEMA = {
    "type": "object",
    "properties": {
        "inflammatory_low": {"type": "integer"},
        "inflammatory_high": {"type": "integer"},
        "comedone_low": {"type": "integer"},
        "comedone_high": {"type": "integer"},
        "mark_low": {"type": "integer"},
        "mark_high": {"type": "integer"},
        "severity_grade": {
            "type": "string",
            "enum": ["clear", "almost clear", "mild", "moderate", "severe"],
        },
        "summary": {"type": "string"},
    },
    "required": [
        "inflammatory_low", "inflammatory_high",
        "comedone_low", "comedone_high",
        "mark_low", "mark_high",
        "severity_grade", "summary",
    ],
}

_ACNE_PROMPT = (
    "This is a cropped photo of a person's face for a dermatology consultation. "
    "You are assisting a dermatologist by giving an APPROXIMATE, assistive count "
    "of acne findings on the visible facial skin — this is not a diagnosis.\n"
    "Report, as conservative ranges (a low and a high estimate for each):\n"
    "1. inflammatory lesions — red papules, pustules, nodules;\n"
    "2. comedones — non-inflammatory blackheads and whiteheads;\n"
    "3. post-acne marks — flat brown/red marks and scars left by healed acne.\n"
    "Also give an overall severity_grade using this scale: 'clear', "
    "'almost clear', 'mild', 'moderate', or 'severe'. Base severity mainly on "
    "the inflammatory lesion load.\n"
    "Count only what is clearly visible; when unsure, widen the range rather than "
    "guessing a precise number. Keep 'summary' to one short clinical sentence. "
    "Do not comment on identity, ethnicity, or attractiveness."
)

_PIGMENT_SCHEMA = {
    "type": "object",
    "properties": {
        "patch_low": {"type": "integer"},
        "patch_high": {"type": "integer"},
        "affected_area_low": {"type": "integer"},   # % of visible facial skin
        "affected_area_high": {"type": "integer"},
        "severity_grade": {
            "type": "string",
            "enum": ["clear", "mild", "moderate", "severe"],
        },
        "summary": {"type": "string"},
    },
    "required": [
        "patch_low", "patch_high",
        "affected_area_low", "affected_area_high",
        "severity_grade", "summary",
    ],
}

_PIGMENT_PROMPT = (
    "This is a cropped photo of a person's face for a dermatology consultation. "
    "You are assisting a dermatologist by giving an APPROXIMATE, assistive "
    "assessment of hyperpigmentation on the visible facial skin — this is not a "
    "diagnosis, and you must NOT judge the person's natural skin tone as a "
    "problem. Assess only pigmentation that is DARKER than the person's own "
    "surrounding base tone (melasma, post-inflammatory hyperpigmentation, "
    "sun/tan patches, dark spots).\n"
    "Report, as conservative ranges (a low and a high estimate):\n"
    "1. patch — the number of distinct darker patches / clusters of dark spots;\n"
    "2. affected_area — the percentage (0-100) of the visible facial skin covered "
    "by darker pigmentation.\n"
    "Also give an overall severity_grade: 'clear', 'mild', 'moderate', or "
    "'severe', based on how extensive and how much darker the pigmentation is "
    "relative to the base tone.\n"
    "In 'summary', note the likely pattern (e.g. malar melasma, PIH, tanning, "
    "freckles) in one short clinical sentence. When unsure, widen the range. Do "
    "not comment on identity, ethnicity, or attractiveness."
)


def compute_erythema(crop_bytes: bytes) -> dict:
    """Deterministic redness metrics from the crop's CIELAB a* channel.

    Returns a relative erythema index and the % of facial-crop pixels that read
    as notably red. Reproducible for the same image; comparable across aligned
    sittings. Not a calibrated clinical erythema meter.
    """
    img = Image.open(io.BytesIO(crop_bytes)).convert("RGB").convert("LAB")
    a = img.split()[1]  # a*: green(0) → red(255), neutral at 128

    mean_a = ImageStat.Stat(a).mean[0]
    # Map mean a* (128..~180 realistic range) onto a friendlier 0..100 index.
    redness_index = round(max(0.0, (mean_a - 128.0)) * (100.0 / 52.0), 1)
    redness_index = min(redness_index, 100.0)

    # Fraction of pixels above the "notably red" threshold.
    hist = a.histogram()  # 256 buckets
    total = sum(hist) or 1
    red_px = sum(hist[_REDNESS_A_THRESHOLD:])
    redness_area_pct = round(100.0 * red_px / total, 1)

    return {"redness_index": redness_index, "redness_area_pct": redness_area_pct}


# YCbCr skin range (classic Cb/Cr thresholds) — used to keep hair/background out
# of the pigmentation variance metric, where they would otherwise dominate.
_CB_LO, _CB_HI = 77, 127
_CR_LO, _CR_HI = 133, 173
# Analysis is statistical, so downscale first: faster pure-Python pixel loops and
# a little denoising, with no material effect on the aggregate numbers.
_PIGMENT_SAMPLE = (160, 160)


def compute_pigmentation(crop_bytes: bytes) -> dict:
    """Deterministic pigmentation metrics from CIELAB L* over skin pixels.

    - unevenness_index: spread (std-dev) of skin lightness — high for melasma /
      blotchy tone, falls as tone evens out. Lower is better.
    - darkness_area_pct: % of skin pixels notably darker than the person's own
      base tone — the coverage of dark patches. Lower is better.

    Both are relative to the image's own skin distribution, so they do NOT flag a
    naturally deep skin tone as pigmentation, and are reproducible per image.
    """
    small = (
        Image.open(io.BytesIO(crop_bytes)).convert("RGB").resize(_PIGMENT_SAMPLE)
    )
    ycc = list(small.convert("YCbCr").getdata())
    lab = list(small.convert("LAB").getdata())

    skin_l = [
        L
        for (_, cb, cr), (L, _, _) in zip(ycc, lab)
        if _CB_LO <= cb <= _CB_HI and _CR_LO <= cr <= _CR_HI
    ]
    if len(skin_l) < 50:  # too little skin detected — fall back to all pixels
        skin_l = [L for (L, _, _) in lab]

    n = len(skin_l)
    mean_l = sum(skin_l) / n
    std_l = math.sqrt(sum((v - mean_l) ** 2 for v in skin_l) / n)

    # Map L* std-dev (0..~50 realistic) to a 0..100 unevenness index.
    unevenness_index = round(min(100.0, std_l * (100.0 / 50.0)), 1)

    # "Dark patch" = clearly below the person's own base tone (0.6 std below mean).
    threshold = mean_l - 0.6 * std_l
    dark = sum(1 for v in skin_l if v < threshold)
    darkness_area_pct = round(100.0 * dark / n, 1)

    return {
        "unevenness_index": unevenness_index,
        "darkness_area_pct": darkness_area_pct,
    }


def _gemini_json(clean: bytes, prompt: str, schema: dict) -> dict:
    """Ask Gemini 3 Pro vision for a structured JSON assessment. Raises on failure."""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Add your paid-tier key to backend/.env "
            "(free-tier keys must never receive patient photos)."
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    try:
        response = client.models.generate_content(
            model=TEXT_MODEL,
            contents=[
                types.Part.from_bytes(data=clean, mime_type="image/jpeg"),
                prompt,
            ],
            config=types.GenerateContentConfig(
                temperature=0,  # reproducible-as-possible measurement
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    except Exception as exc:  # surface SDK/network errors readably
        raise RuntimeError(f"Gemini call failed ({TEXT_MODEL}): {exc}") from exc

    text = getattr(response, "text", None)
    if not text:
        raise RuntimeError(f"Gemini ({TEXT_MODEL}) returned no analysis.")
    try:
        return json.loads(text)
    except ValueError as exc:
        raise RuntimeError(f"Gemini ({TEXT_MODEL}) returned invalid JSON: {text}") from exc


def analyze_acne(crop_bytes: bytes):
    """Full acne analysis: deterministic erythema + Gemini counts/grade.

    Erythema is always computed. If the Gemini count fails, the analysis still
    succeeds with the deterministic metrics and an `ai_error` note, so a sitting
    is never blocked by a transient API problem. Returns (metrics, model_used).
    """
    clean = strip_metadata(crop_bytes)
    metrics: dict = {"erythema": compute_erythema(clean)}

    model_used = None
    try:
        counts = _gemini_json(clean, _ACNE_PROMPT, _ACNE_SCHEMA)
        metrics["counts"] = {
            "inflammatory": [counts["inflammatory_low"], counts["inflammatory_high"]],
            "comedones": [counts["comedone_low"], counts["comedone_high"]],
            "marks": [counts["mark_low"], counts["mark_high"]],
        }
        metrics["severity_grade"] = counts["severity_grade"]
        metrics["summary"] = counts["summary"]
        model_used = TEXT_MODEL
    except RuntimeError as exc:
        metrics["ai_error"] = str(exc)

    return metrics, model_used


def analyze_pigmentation(crop_bytes: bytes):
    """Full pigmentation analysis: deterministic tone metrics + Gemini patches/grade.

    Same contract as analyze_acne: deterministic metrics always computed, Gemini
    failure is non-fatal. Returns (metrics, model_used).
    """
    clean = strip_metadata(crop_bytes)
    metrics: dict = {"pigmentation": compute_pigmentation(clean)}

    model_used = None
    try:
        r = _gemini_json(clean, _PIGMENT_PROMPT, _PIGMENT_SCHEMA)
        metrics["patches"] = {"dark_patches": [r["patch_low"], r["patch_high"]]}
        metrics["affected_area_pct"] = [r["affected_area_low"], r["affected_area_high"]]
        metrics["severity_grade"] = r["severity_grade"]
        metrics["summary"] = r["summary"]
        model_used = TEXT_MODEL
    except RuntimeError as exc:
        metrics["ai_error"] = str(exc)

    return metrics, model_used


# Dispatcher used by the API layer — keeps procedure→analyzer mapping in one place.
_ANALYZERS = {
    "acne": analyze_acne,
    "pigmentation": analyze_pigmentation,
}


def run_analysis(crop_bytes: bytes, procedure_key: str):
    """Route a crop to the right per-procedure analyzer. Returns (metrics, model)."""
    analyzer = _ANALYZERS.get(procedure_key)
    if not analyzer:
        raise RuntimeError(f"No AI analysis is defined for procedure '{procedure_key}'.")
    return analyzer(crop_bytes)
