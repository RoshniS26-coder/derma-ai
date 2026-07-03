/**
 * MediaPipe FaceLandmarker wrapper.
 *
 * MediaPipe is the "anchor" of the pipeline: it locates the face (478 3D
 * landmarks) so we know WHERE to apply effects — it does not alter pixels.
 * It also enforces the privacy contract: only the region it computes here
 * (forehead + periorbital + margin) is ever sent to the AI service.
 */

import {
  DrawingUtils,
  FaceLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import type { Region } from "./api";

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

// WASM + model are vendored under public/mediapipe (copied from the installed
// @mediapipe/tasks-vision package) so the JS and WASM versions always match
// and the analysis works offline in a clinic.
export function getLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = FilesetResolver.forVisionTasks("/mediapipe/wasm").then(
      (vision) =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/mediapipe/face_landmarker.task",
          },
          runningMode: "IMAGE",
          numFaces: 1,
        })
    );
    // Allow retry after a failed init instead of caching the rejection.
    landmarkerPromise.catch(() => {
      landmarkerPromise = null;
    });
  }
  return landmarkerPromise;
}

export async function detectLandmarks(
  image: HTMLImageElement | HTMLCanvasElement
): Promise<NormalizedLandmark[] | null> {
  const landmarker = await getLandmarker();
  try {
    const result = landmarker.detect(image);
    return result.faceLandmarks[0] ?? null;
  } catch (e) {
    throw new Error(
      `Face analysis failed: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

// Canonical FaceMesh indices
const FACE_TOP = 10;
const CHIN = 152;
const LEFT_SIDE = 234;
const RIGHT_SIDE = 454;
const LEFT_BROW = [70, 63, 105, 66, 107];
const RIGHT_BROW = [336, 296, 334, 293, 300];
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;
const LEFT_EYE_LOWER = 145;
const RIGHT_EYE_LOWER = 374;

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/**
 * Botox treatment crop: forehead + glabella + periorbital area, with context
 * margin for tone-matched blending. This box — and nothing more — is uploaded.
 */
export function computeBotoxRegion(
  lm: NormalizedLandmark[],
  imgW: number,
  imgH: number
): Region {
  const faceTop = lm[FACE_TOP].y;
  const faceH = lm[CHIN].y - faceTop;
  const eyeBottom = Math.max(lm[LEFT_EYE_LOWER].y, lm[RIGHT_EYE_LOWER].y);

  const top = faceTop - 0.28 * faceH; // reach toward the hairline
  const bottom = eyeBottom + 0.12 * faceH; // context below the eyes
  const left = lm[LEFT_SIDE].x - 0.06;
  const right = lm[RIGHT_SIDE].x + 0.06;

  const x = clamp(left * imgW, 0, imgW - 1);
  const y = clamp(top * imgH, 0, imgH - 1);
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(clamp(right * imgW, 0, imgW) - x),
    h: Math.round(clamp(bottom * imgH, 0, imgH) - y),
  };
}

// Upward extension of the face crop, as a fraction of face height. The top
// FaceMesh landmark sits around the upper forehead, not the hairline, so this
// reaches past it. Pigmentation gets a wider margin because forehead/temple
// lentigines commonly sit high on the forehead and were being cropped out on
// tilted/side faces; acne keeps the tighter default.
export const FOREHEAD_MARGIN_DEFAULT = 0.18;
export const FOREHEAD_MARGIN_PIGMENTATION = 0.34;

export function foreheadMarginFor(procedureKey: string): number {
  return procedureKey === "pigmentation"
    ? FOREHEAD_MARGIN_PIGMENTATION
    : FOREHEAD_MARGIN_DEFAULT;
}

/**
 * Full-face treatment crop for acne/pigmentation expected-progress previews:
 * the face bounding box with margin (lesions/patches can be anywhere on the
 * face). Hair/background beyond the margin stays out of the upload.
 * `topMargin` is the upward reach as a fraction of face height (see
 * FOREHEAD_MARGIN_* / foreheadMarginFor).
 */
export function computeFaceRegion(
  lm: NormalizedLandmark[],
  imgW: number,
  imgH: number,
  topMargin: number = FOREHEAD_MARGIN_DEFAULT
): Region {
  const xs = lm.map((p) => p.x);
  const ys = lm.map((p) => p.y);
  const faceH = Math.max(...ys) - Math.min(...ys);
  const top = Math.min(...ys) - topMargin * faceH; // include forehead to hairline
  const bottom = Math.max(...ys) + 0.06 * faceH;
  const left = Math.min(...xs) - 0.05;
  const right = Math.max(...xs) + 0.05;

  const x = clamp(left * imgW, 0, imgW - 1);
  const y = clamp(top * imgH, 0, imgH - 1);
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(clamp(right * imgW, 0, imgW) - x),
    h: Math.round(clamp(bottom * imgH, 0, imgH) - y),
  };
}

export type Zone = { label: string; box: Region };

/** Treatment zones highlighted on the "How the AI works" visualization. */
export function computeBotoxZones(
  lm: NormalizedLandmark[],
  imgW: number,
  imgH: number
): Zone[] {
  const faceTop = lm[FACE_TOP].y;
  const faceH = lm[CHIN].y - faceTop;
  const browYs = [...LEFT_BROW, ...RIGHT_BROW].map((i) => lm[i].y);
  const browTop = Math.min(...browYs);
  const browXs = [...LEFT_BROW, ...RIGHT_BROW].map((i) => lm[i].x);

  const px = (r: { x: number; y: number; w: number; h: number }): Region => ({
    x: Math.round(r.x * imgW),
    y: Math.round(r.y * imgH),
    w: Math.round(r.w * imgW),
    h: Math.round(r.h * imgH),
  });

  const forehead = px({
    x: Math.min(...browXs),
    y: faceTop - 0.08 * faceH,
    w: Math.max(...browXs) - Math.min(...browXs),
    h: browTop - faceTop + 0.05 * faceH,
  });

  const innerL = lm[107];
  const innerR = lm[336];
  const glabella = px({
    x: innerL.x - 0.01,
    y: Math.min(innerL.y, innerR.y) - 0.06 * faceH,
    w: innerR.x - innerL.x + 0.02,
    h: 0.12 * faceH,
  });

  const crowBox = (outerIdx: number, sideIdx: number): Region =>
    px({
      x: Math.min(lm[outerIdx].x, lm[sideIdx].x),
      y: lm[outerIdx].y - 0.06 * faceH,
      w: Math.abs(lm[sideIdx].x - lm[outerIdx].x),
      h: 0.12 * faceH,
    });

  return [
    { label: "Forehead lines", box: forehead },
    { label: "Glabella (frown lines)", box: glabella },
    { label: "Crow's feet L", box: crowBox(LEFT_EYE_OUTER, LEFT_SIDE) },
    { label: "Crow's feet R", box: crowBox(RIGHT_EYE_OUTER, RIGHT_SIDE) },
  ];
}

/**
 * Brow-lock check (clinical rule in code, not prompts): compare eyebrow height
 * relative to the eye line, before vs. after generation. Flags "spocked"/
 * arched brows the model may have introduced.
 */
export function browHeightDelta(
  original: NormalizedLandmark[],
  simulated: NormalizedLandmark[]
): number {
  const height = (lm: NormalizedLandmark[]) => {
    const browY =
      [...LEFT_BROW, ...RIGHT_BROW].reduce((s, i) => s + lm[i].y, 0) /
      (LEFT_BROW.length + RIGHT_BROW.length);
    const eyeY = (lm[LEFT_EYE_OUTER].y + lm[RIGHT_EYE_OUTER].y) / 2;
    const faceH = lm[CHIN].y - lm[FACE_TOP].y;
    return (eyeY - browY) / faceH;
  };
  return Math.abs(height(simulated) - height(original));
}

export const BROW_DELTA_TOLERANCE = 0.015;

/** Render the 478-point mesh (tesselation + contours) onto an overlay canvas. */
export function drawMesh(
  canvas: HTMLCanvasElement,
  lm: NormalizedLandmark[]
): void {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const utils = new DrawingUtils(ctx);
  utils.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_TESSELATION, {
    color: "rgba(56, 189, 248, 0.25)",
    lineWidth: 0.6,
  });
  utils.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, {
    color: "rgba(56, 189, 248, 0.9)",
    lineWidth: 1.5,
  });
  utils.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, {
    color: "rgba(167, 139, 250, 0.9)",
    lineWidth: 2,
  });
  utils.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW, {
    color: "rgba(167, 139, 250, 0.9)",
    lineWidth: 2,
  });
}
