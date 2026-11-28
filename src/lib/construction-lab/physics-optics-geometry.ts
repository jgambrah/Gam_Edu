/**
 * GAM EDU — Step 5G.1 Pure Deterministic Optical Ray Geometry & Viewport Clipping Helper
 *
 * Pure TypeScript, zero React/DOM dependencies.
 * Guarantees scientifically accurate ray construction for:
 *   - converging-lens (f > 0, F at cx - f, F' at cx + f)
 *   - diverging-lens  (f < 0, virtual F at cx - |f|, F' at cx + |f|)
 *   - concave-mirror  (f > 0, real F at cx - f, C at cx - 2f in front of mirror)
 *   - convex-mirror   (f < 0, virtual F at cx + |f|, C at cx + 2|f| BEHIND mirror)
 *
 * Key scientific invariants:
 * - Uniform linear scale (pxPerCm) in both x and y so ray slopes and magnification are NEVER distorted.
 * - Never independently clamps object/image coordinates; clips outgoing rays and virtual extensions
 *   to viewport bounds via exact Liang-Barsky ray clipping, preserving exact mathematical slopes.
 * - At u = f (converging lens / concave mirror), outgoing principal rays emerge strictly parallel.
 * - Reports `isImageOffScreen` cleanly when the true image lies outside the SVG viewport.
 */

import { computeOpticalImage, type OpticalElementKind, type OpticalImageResult } from './physics-workbench-engine';

export interface OpticalPoint {
  x: number;
  y: number;
}

export interface OpticalSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'incident' | 'outgoing' | 'virtual-extension';
  rayId: 'ray-parallel' | 'ray-centre' | 'ray-focal';
  /** Exact mathematical slope dy/dx (null if vertical) */
  slope: number | null;
}

export interface OpticalFocalMarker {
  label: string;
  x: number;
  y: number;
  side: 'object' | 'behind-or-image';
  inViewport: boolean;
}

export interface OpticalDiagramGeometry {
  viewWidth: number;
  viewHeight: number;
  cx: number;
  axisY: number;
  pxPerCm: number;
  elementKind: OpticalElementKind;
  optics: OpticalImageResult;
  objectBase: OpticalPoint;
  objectTip: OpticalPoint;
  isObjectOffScreen: boolean;
  /** True unclipped image coordinates (null if imageAtInfinity) */
  imageBase: OpticalPoint | null;
  imageTip: OpticalPoint | null;
  isImageOffScreen: boolean;
  focalMarkers: OpticalFocalMarker[];
  segments: OpticalSegment[];
}

const VIEW_W = 400;
const VIEW_H = 220;
const CX = 200;
const AXIS_Y = 110;
const MARGIN = 12;
const PX_PER_CM = 3.0;

/**
 * Clips a semi-infinite ray P(t) = origin + t * dir (t >= 0) against the rectangle [xMin, xMax] x [yMin, yMax].
 * Returns the clipped segment from origin (if inside) to the boundary exit point, preserving exact slope.
 */
export function clipRayFromOrigin(
  origin: OpticalPoint,
  dir: OpticalPoint,
  bounds = { xMin: MARGIN, xMax: VIEW_W - MARGIN, yMin: MARGIN, yMax: VIEW_H - MARGIN },
): { x1: number; y1: number; x2: number; y2: number } | null {
  let tMin = 0;
  let tMax = 1e6;

  const p = [-dir.x, dir.x, -dir.y, dir.y];
  const q = [
    origin.x - bounds.xMin,
    bounds.xMax - origin.x,
    origin.y - bounds.yMin,
    bounds.yMax - origin.y,
  ];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > tMin) tMin = t;
      } else {
        if (t < tMax) tMax = t;
      }
      if (tMin > tMax) return null;
    }
  }

  return {
    x1: origin.x + tMin * dir.x,
    y1: origin.y + tMin * dir.y,
    x2: origin.x + tMax * dir.x,
    y2: origin.y + tMax * dir.y,
  };
}

/**
 * Clips a finite segment A -> B to viewport bounds while preserving exact slope.
 */
export function clipFiniteSegment(
  a: OpticalPoint,
  b: OpticalPoint,
  bounds = { xMin: MARGIN, xMax: VIEW_W - MARGIN, yMin: MARGIN, yMax: VIEW_H - MARGIN },
): { x1: number; y1: number; x2: number; y2: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let tMin = 0;
  let tMax = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [a.x - bounds.xMin, bounds.xMax - a.x, a.y - bounds.yMin, bounds.yMax - a.y];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > tMin) tMin = t;
      } else {
        if (t < tMax) tMax = t;
      }
      if (tMin > tMax) return null;
    }
  }
  return {
    x1: a.x + tMin * dx,
    y1: a.y + tMin * dy,
    x2: a.x + tMax * dx,
    y2: a.y + tMax * dy,
  };
}

function makeSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  kind: OpticalSegment['kind'],
  rayId: OpticalSegment['rayId'],
): OpticalSegment {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return {
    x1,
    y1,
    x2,
    y2,
    kind,
    rayId,
    slope: Math.abs(dx) < 1e-9 ? null : dy / dx,
  };
}

export function buildOpticalDiagramGeometry(input: {
  elementKind: OpticalElementKind;
  focalLengthMagCm: number;
  objectDistanceCm: number;
  objectHeightCm: number;
}): OpticalDiagramGeometry {
  const optics = computeOpticalImage(input);
  const fMag = input.focalLengthMagCm;
  const u = input.objectDistanceCm;
  const ho = input.objectHeightCm;
  const fPx = fMag * PX_PER_CM;

  const objectBase: OpticalPoint = { x: CX - u * PX_PER_CM, y: AXIS_Y };
  const objectTip: OpticalPoint = { x: CX - u * PX_PER_CM, y: AXIS_Y - ho * PX_PER_CM };
  const isObjectOffScreen =
    objectTip.x < MARGIN || objectTip.x > VIEW_W - MARGIN || objectTip.y < MARGIN || objectTip.y > VIEW_H - MARGIN;

  const isMirror = input.elementKind === 'concave-mirror' || input.elementKind === 'convex-mirror';

  // Exact unclipped image coordinates (real-is-positive: lenses form real images on +x; mirrors form real images on -x!)
  let imageBase: OpticalPoint | null = null;
  let imageTip: OpticalPoint | null = null;
  let isImageOffScreen = false;

  if (optics.ok && !optics.imageAtInfinity && optics.exactImageDistanceCm !== null && optics.exactImageHeightCm !== null) {
    const vPx = optics.exactImageDistanceCm * PX_PER_CM;
    const hiPx = optics.exactImageHeightCm * PX_PER_CM;
    const imgX = isMirror ? CX - vPx : CX + vPx;
    const imgY = AXIS_Y - hiPx;
    imageBase = { x: imgX, y: AXIS_Y };
    imageTip = { x: imgX, y: imgY };
    isImageOffScreen =
      imgX < MARGIN || imgX > VIEW_W - MARGIN || imgY < MARGIN || imgY > VIEW_H - MARGIN;
  }

  // Focal & curvature markers (convex mirror F and C are strictly BEHIND the mirror at +fPx, +2*fPx!)
  const focalMarkers: OpticalFocalMarker[] = [];
  const pushMarker = (label: string, x: number, side: 'object' | 'behind-or-image') => {
    focalMarkers.push({
      label,
      x,
      y: AXIS_Y,
      side,
      inViewport: x >= MARGIN && x <= VIEW_W - MARGIN,
    });
  };

  if (input.elementKind === 'converging-lens' || input.elementKind === 'diverging-lens') {
    pushMarker('F', CX - fPx, 'object');
    pushMarker('2F', CX - 2 * fPx, 'object');
    pushMarker("F'", CX + fPx, 'behind-or-image');
    pushMarker("2F'", CX + 2 * fPx, 'behind-or-image');
  } else if (input.elementKind === 'concave-mirror') {
    pushMarker('F', CX - fPx, 'object');
    pushMarker('C', CX - 2 * fPx, 'object');
  } else {
    // Convex mirror: virtual focus F and centre of curvature C lie BEHIND the mirror!
    pushMarker('F', CX + fPx, 'behind-or-image');
    pushMarker('C', CX + 2 * fPx, 'behind-or-image');
  }

  const segments: OpticalSegment[] = [];
  if (!optics.ok) {
    return {
      viewWidth: VIEW_W,
      viewHeight: VIEW_H,
      cx: CX,
      axisY: AXIS_Y,
      pxPerCm: PX_PER_CM,
      elementKind: input.elementKind,
      optics,
      objectBase,
      objectTip,
      isObjectOffScreen,
      imageBase,
      imageTip,
      isImageOffScreen,
      focalMarkers,
      segments,
    };
  }

  // Hit point on optical plane for Ray 1 (parallel to principal axis)
  const hit1: OpticalPoint = { x: CX, y: objectTip.y };
  const inc1 = clipFiniteSegment(objectTip, hit1);
  if (inc1) segments.push(makeSegment(inc1.x1, inc1.y1, inc1.x2, inc1.y2, 'incident', 'ray-parallel'));

  // Hit point for Ray 2 (through optical centre O for lenses, or vertex V for mirrors)
  const hit2: OpticalPoint = { x: CX, y: AXIS_Y };
  const inc2 = clipFiniteSegment(objectTip, hit2);
  if (inc2) segments.push(makeSegment(inc2.x1, inc2.y1, inc2.x2, inc2.y2, 'incident', 'ray-centre'));

  if (input.elementKind === 'converging-lens') {
    // Ray 1 outgoing: from (CX, objTopY) through F' (CX + fPx, AXIS_Y)
    const dir1 = { x: fPx, y: AXIS_Y - hit1.y };
    const out1 = clipRayFromOrigin(hit1, dir1);
    if (out1) segments.push(makeSegment(out1.x1, out1.y1, out1.x2, out1.y2, 'outgoing', 'ray-parallel'));

    // Ray 2 outgoing: straight through optical centre (CX, AXIS_Y) continuing right
    const dir2 = { x: hit2.x - objectTip.x, y: hit2.y - objectTip.y };
    const out2 = clipRayFromOrigin(hit2, dir2);
    if (out2) segments.push(makeSegment(out2.x1, out2.y1, out2.x2, out2.y2, 'outgoing', 'ray-centre'));

    // Virtual backward extensions when image is virtual (u < f)
    if (optics.imageNature === 'virtual' && imageTip) {
      const ext1 = clipFiniteSegment(hit1, imageTip);
      if (ext1) segments.push(makeSegment(ext1.x1, ext1.y1, ext1.x2, ext1.y2, 'virtual-extension', 'ray-parallel'));
      const ext2 = clipFiniteSegment(objectTip, imageTip);
      if (ext2) segments.push(makeSegment(ext2.x1, ext2.y1, ext2.x2, ext2.y2, 'virtual-extension', 'ray-centre'));
    }
  } else if (input.elementKind === 'diverging-lens') {
    // Ray 1 outgoing: diverges to the right AWAY from near-side virtual focus F (CX - fPx, AXIS_Y)
    const dir1 = { x: fPx, y: hit1.y - AXIS_Y };
    const out1 = clipRayFromOrigin(hit1, dir1);
    if (out1) segments.push(makeSegment(out1.x1, out1.y1, out1.x2, out1.y2, 'outgoing', 'ray-parallel'));
    // Virtual extension backward from hit1 to F (passes right through virtual image tip!)
    const ext1 = clipFiniteSegment(hit1, { x: CX - fPx, y: AXIS_Y });
    if (ext1) segments.push(makeSegment(ext1.x1, ext1.y1, ext1.x2, ext1.y2, 'virtual-extension', 'ray-parallel'));

    // Ray 2 outgoing: straight through optical centre
    const dir2 = { x: hit2.x - objectTip.x, y: hit2.y - objectTip.y };
    const out2 = clipRayFromOrigin(hit2, dir2);
    if (out2) segments.push(makeSegment(out2.x1, out2.y1, out2.x2, out2.y2, 'outgoing', 'ray-centre'));
  } else if (input.elementKind === 'concave-mirror') {
    // Ray 1 reflected: from (CX, objTopY) through front focus F (CX - fPx, AXIS_Y) travelling LEFT
    const dir1 = { x: -fPx, y: AXIS_Y - hit1.y };
    const out1 = clipRayFromOrigin(hit1, dir1);
    if (out1) segments.push(makeSegment(out1.x1, out1.y1, out1.x2, out1.y2, 'outgoing', 'ray-parallel'));

    // Ray 2 reflected at vertex: symmetric angle below axis, travelling LEFT
    const dir2 = { x: -(hit2.x - objectTip.x), y: hit2.y - objectTip.y };
    const out2 = clipRayFromOrigin(hit2, dir2);
    if (out2) segments.push(makeSegment(out2.x1, out2.y1, out2.x2, out2.y2, 'outgoing', 'ray-centre'));

    // Virtual extensions behind mirror (right side) when u < f
    if (optics.imageNature === 'virtual' && imageTip) {
      const ext1 = clipFiniteSegment(hit1, imageTip);
      if (ext1) segments.push(makeSegment(ext1.x1, ext1.y1, ext1.x2, ext1.y2, 'virtual-extension', 'ray-parallel'));
      const ext2 = clipFiniteSegment(hit2, imageTip);
      if (ext2) segments.push(makeSegment(ext2.x1, ext2.y1, ext2.x2, ext2.y2, 'virtual-extension', 'ray-centre'));
    }
  } else {
    // Convex mirror:
    // Ray 1 reflected: reflects to the LEFT away from behind-mirror focus F (CX + fPx, AXIS_Y)
    const dir1 = { x: -fPx, y: hit1.y - AXIS_Y };
    const out1 = clipRayFromOrigin(hit1, dir1);
    if (out1) segments.push(makeSegment(out1.x1, out1.y1, out1.x2, out1.y2, 'outgoing', 'ray-parallel'));
    // Dashed virtual extension behind mirror from hit1 to F (CX + fPx, AXIS_Y)
    const ext1 = clipFiniteSegment(hit1, { x: CX + fPx, y: AXIS_Y });
    if (ext1) segments.push(makeSegment(ext1.x1, ext1.y1, ext1.x2, ext1.y2, 'virtual-extension', 'ray-parallel'));

    // Ray 2 reflected at vertex: symmetric angle below axis, travelling LEFT
    const dir2 = { x: -(hit2.x - objectTip.x), y: hit2.y - objectTip.y };
    const out2 = clipRayFromOrigin(hit2, dir2);
    if (out2) segments.push(makeSegment(out2.x1, out2.y1, out2.x2, out2.y2, 'outgoing', 'ray-centre'));
    // Dashed virtual extension behind mirror from vertex to virtual image tip
    if (imageTip) {
      const ext2 = clipFiniteSegment(hit2, imageTip);
      if (ext2) segments.push(makeSegment(ext2.x1, ext2.y1, ext2.x2, ext2.y2, 'virtual-extension', 'ray-centre'));
    }
  }

  return {
    viewWidth: VIEW_W,
    viewHeight: VIEW_H,
    cx: CX,
    axisY: AXIS_Y,
    pxPerCm: PX_PER_CM,
    elementKind: input.elementKind,
    optics,
    objectBase,
    objectTip,
    isObjectOffScreen,
    imageBase,
    imageTip,
    isImageOffScreen,
    focalMarkers,
    segments,
  };
}
