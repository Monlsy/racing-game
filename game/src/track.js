// The circuit: a closed Catmull-Rom loop through the control points, resampled at a uniform
// arc length so every car can measure its progress, its distance from the centreline and the
// curvature ahead. Nothing here draws or knows about the screen.
import { TRACK_HALF_WIDTH, TRACK_POINTS } from './config.js';

/** Distance between resampled centreline points, in world units. */
const SAMPLE_STEP = 6;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const points = TRACK_POINTS;
  const n = points.length;
  const dense = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let k = 0; k < 24; k += 1) dense.push(catmullRom(p0, p1, p2, p3, k / 24));
  }
  // Walk the dense polyline and keep points SAMPLE_STEP apart along its length.
  const samples = [];
  let carry = 0;
  let prev = dense[0];
  let acc = 0;
  samples.push({ x: prev[0], y: prev[1], s: 0, angle: 0 });
  for (let i = 1; i <= dense.length; i += 1) {
    const p = dense[i % dense.length];
    const dx = p[0] - prev[0];
    const dy = p[1] - prev[1];
    const seg = Math.hypot(dx, dy);
    acc += seg;
    carry += seg;
    while (carry >= SAMPLE_STEP) {
      const overshoot = carry - SAMPLE_STEP;
      const f = seg === 0 ? 0 : 1 - overshoot / seg;
      const x = prev[0] + dx * f;
      const y = prev[1] + dy * f;
      samples.push({ x, y, s: acc - overshoot, angle: 0 });
      carry -= SAMPLE_STEP;
    }
    prev = p;
  }
  // Tangents, then the total length.
  const count = samples.length;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { samples, length };
}

const built = buildSamples();

export const TRACK = {
  samples: built.samples,
  length: built.length,
  halfWidth: TRACK_HALF_WIDTH,
  count: built.samples.length,
};

/** Index of the centreline sample nearest (x, y), searching a window around `guess`. */
export function nearestIndex(x, y, guess) {
  const { samples, count } = TRACK;
  const window = 90;
  let best = guess;
  let bestD = Infinity;
  const start = guess - window;
  for (let k = 0; k <= window * 2; k += 1) {
    const i = (((start + k) % count) + count) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the window found nothing close (a teleport or the first call), scan everything.
  if (bestD > 400 * 400) {
    for (let i = 0; i < count; i += 1) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

/** Arc distance of sample `index` along the loop. */
export function sampleS(index) {
  return TRACK.samples[((index % TRACK.count) + TRACK.count) % TRACK.count].s;
}

/** Centreline point `ahead` units past arc distance `s` (wraps around the loop). */
export function pointAt(s, ahead = 0) {
  const { samples, length, count } = TRACK;
  let target = (s + ahead) % length;
  if (target < 0) target += length;
  const approx = Math.floor((target / length) * count);
  let best = approx;
  let bestD = Infinity;
  for (let k = -3; k <= 3; k += 1) {
    const i = (((approx + k) % count) + count) % count;
    const d = Math.abs(samples[i].s - target);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return samples[best];
}

/** How sharply the track bends `ahead` units past arc distance `s`: 0 on a straight, rising
 * toward 1 in a hairpin. Averaged over a short window so one sample never decides it. */
export function curvatureAt(s, ahead = 0) {
  const a = pointAt(s, ahead).angle;
  const b = pointAt(s, ahead + 90).angle;
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.min(1, Math.abs(diff) / 1.1);
}

/** Signed lateral offset of (x, y) from the centreline at sample `index`: positive is left
 * of the direction of travel. */
export function lateralOffset(x, y, index) {
  const p = TRACK.samples[index];
  const dx = x - p.x;
  const dy = y - p.y;
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return dx * nx + dy * ny;
}
