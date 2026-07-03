"""Gemini image-edit call for Botox simulation.

Privacy contract (locked, see CLAUDE.md):
- Input here is ALREADY a crop (forehead + periorbital + ~25% margin), extracted
  client-side with MediaPipe. The full face never reaches this module.
- Images are re-encoded before upload, which drops EXIF/GPS metadata.
- The payload carries no patient identifiers.

Uses the google-genai SDK so a later Vertex AI switch is client-config only.
"""

import io
import os

from PIL import Image

MODEL = os.environ.get("GEMINI_IMAGE_MODEL", "gemini-3-pro-image-preview")

# Clinical rules are stated in the prompt AND re-checked client-side against
# MediaPipe landmarks (brow-lock). The prompt alone is not trusted.
PROMPTS = {
    # Botox: predicted treatment result (fast, predictable procedure).
    # Each target wrinkle group is called out separately and emphatically so the
    # model does not under-apply the fine, low-contrast ones (crow's feet, and
    # the glabella — which the brow-lock rule below otherwise makes the model
    # avoid, since the '11' lines sit in the very skin it is told not to disturb).
    "botox": (
        "This is a cropped photo of a person's forehead and eye area, for a medical "
        "aesthetic consultation. Simulate the result of a FULL, effective botulinum "
        "toxin (Botox) treatment. Apply ALL THREE of the following edits with equal, "
        "strong effect — none is optional, and the glabella and eye-corner edits are "
        "just as important as the forehead:\n"
        "1. FOREHEAD: completely erase the horizontal forehead lines so the forehead "
        "skin is smooth and flat.\n"
        "2. GLABELLA (critical — do not skip): erase the vertical '11' frown lines in "
        "the patch of skin BETWEEN the eyebrows, just above the bridge of the nose. "
        "Make that skin completely smooth and flat with no vertical creases. "
        "Smoothing this skin is REQUIRED and is not the same thing as moving the "
        "eyebrows — flatten the creases while leaving each eyebrow exactly where it "
        "is.\n"
        "3. CROW'S FEET (critical — do not skip): at the OUTER corner of BOTH eyes, "
        "fully remove the fine radiating fan of wrinkle lines that spread sideways "
        "toward the temples. These are subtle and easy to miss — treat them as a "
        "primary target and make sure the skin beside each outer eye corner becomes "
        "smooth on BOTH the left and right sides.\n"
        "Strict requirements: preserve natural skin texture and visible pores (do not "
        "airbrush to a plastic finish), keep the exact same skin tone and brightness "
        "(do not lighten the skin), keep the eyebrows in exactly the same position and "
        "shape (do not lift, arch, or reshape them — this refers to the eyebrow hair "
        "itself, NOT the skin between the brows, which you should smooth), keep the "
        "eyes open the same amount, and keep hair, lighting, framing and everything "
        "else pixel-identical. Output only the edited image at the same resolution."
    ),
    # Acne / pigmentation: ILLUSTRATIVE expected end-of-course improvement, not a
    # predicted result. Frontend blends intermediate stages from this single edit
    # and labels every frame as an estimate.
    "acne": (
        "This is a cropped photo of a person's face with active acne, for a medical "
        "dermatology consultation. Edit it to show the expected improvement after a "
        "completed acne treatment course: remove or strongly fade the active "
        "inflammatory lesions (pimples, papules, pustules) and reduce the redness. "
        "Keep it realistic — faint residual post-acne marks are acceptable. Strict "
        "requirements: preserve the person's identity exactly, preserve natural skin "
        "texture and visible pores (do not airbrush), keep the exact same overall "
        "skin tone and brightness (do not lighten or whiten the skin). Change ONLY "
        "the skin — do not alter facial structure, expression or pose. Do NOT touch "
        "the eyes: if the eyes are closed keep them fully closed, and if open keep "
        "the same gaze — never open, close, redraw or add eyes. Keep hair, eyebrows, "
        "lips, lighting, angle and framing pixel-identical. Output only the edited "
        "image at the same resolution."
    ),
    "pigmentation": (
        "This is a cropped photo of a person's face for a medical dermatology "
        "consultation. The face may be at an angle (three-quarter or side view) and "
        "only part of the face may be in frame — that is fine, treat whatever skin "
        "is visible. Edit the image to show the expected improvement after a "
        "completed pigmentation treatment course.\n"
        "Across the ENTIRE area of visible facial skin — the forehead (up to the "
        "hairline), the temples, the skin around (but not including) the eyes, the "
        "nose, BOTH cheeks, the upper lip, the chin and the jaw — fade every darker "
        "mark (sun spots / solar lentigines, age spots, freckling, melasma and "
        "tanning) and even out the skin tone so those patches blend into the "
        "person's own surrounding base tone. Do not stop at the most obvious area: "
        "treat every region of visible skin equally. The FOREHEAD and TEMPLE are "
        "the easiest to overlook — make sure their spots are faded just as fully as "
        "the cheek's.\n"
        "Strict requirements: do NOT lighten the person's overall natural skin tone "
        "— only even out the darker spots to match the base tone; preserve the "
        "person's identity, facial structure, expression and pose exactly; preserve "
        "natural skin texture and visible pores (do not airbrush to a plastic "
        "finish). Change ONLY the skin colour — do NOT touch the eyes: if the eyes "
        "are closed keep them fully closed, and if open keep the same gaze — never "
        "open, close, redraw or add eyes. Keep hair, eyebrows, lips, lighting, angle "
        "and framing pixel-identical. Output only the edited image at the same "
        "resolution."
    ),
}


def strip_metadata(image_bytes: bytes) -> bytes:
    """Re-encode to JPEG, dropping EXIF/GPS and any embedded metadata."""
    img = Image.open(io.BytesIO(image_bytes))
    if img.mode != "RGB":
        img = img.convert("RGB")
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=95)
    return out.getvalue()


def run_simulation(crop_bytes: bytes, procedure_key: str) -> bytes:
    """Send the sanitized crop to Nano Banana Pro; return the edited crop bytes.

    Raises RuntimeError with a readable message on any failure so the API layer
    can surface it to the doctor UI.
    """
    prompt = PROMPTS.get(procedure_key)
    if not prompt:
        raise RuntimeError(f"No AI preview is defined for procedure '{procedure_key}'.")

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Add your paid-tier key to backend/.env "
            "(free-tier keys must never receive patient photos)."
        )

    from google import genai
    from google.genai import types

    clean = strip_metadata(crop_bytes)
    client = genai.Client(api_key=api_key)

    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[
                types.Part.from_bytes(data=clean, mime_type="image/jpeg"),
                prompt,
            ],
        )
    except Exception as exc:  # surface SDK/network errors readably
        raise RuntimeError(f"Gemini call failed ({MODEL}): {exc}") from exc

    for candidate in response.candidates or []:
        for part in candidate.content.parts or []:
            if part.inline_data and part.inline_data.data:
                return part.inline_data.data

    raise RuntimeError(
        f"Gemini ({MODEL}) returned no image. "
        f"Text response: {getattr(response, 'text', None) or 'none'}"
    )
