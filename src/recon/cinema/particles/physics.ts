// Pure layout/physics helpers for the particle clouds (PROMPT_UI_CINEMATIC §4). No DOM in here: unit-tested in physics.test.ts.

/** Accent colour, used only for active/focused clouds. */
export const ACCENT = "#FF6B00";
/** Share of a cloud's particles that turn orange when `accent` is on. */
export const ACCENT_SHARE = 0.18;
/** §4.2: the mouse reaction zone is 1.35 × R_base (ellipse-normalised distance). */
export const ZONE = 1.35;
/** §4.2: expansion range of the whole cloud while the mouse is inside the zone. */
export const SCALE_MIN = 1.15;
export const SCALE_MAX = 1.2;
/** §4.1 / §4.2: drift and micro-vibration amplitude range in CSS px. */
export const AMP_MIN = 1;
export const AMP_MAX = 2.5;
/** §4.2: exponential easing factor per 60 Hz frame. */
export const EASE = 0.08;
/** Per-particle opacity range (×dim). */
export const ALPHA_MIN = 0.25;
export const ALPHA_MAX = 0.95;

/** Reference box: a 480 px wide cloud holds ≈120 particles at density 0.15 and ≈900 at density 1. */
export const REF_AREA = 480 * 200;
export const COUNT_SPARSE = 120;
export const COUNT_DENSE = 900;
export const COUNT_FLOOR = 48;
export const COUNT_CEIL = 2400;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Particle count from density (0..1) and box size: linear in density, linear in area. */
export function particleCount(density: number, width: number, height: number): number {
  const d = Number.isFinite(density) ? Math.min(1, Math.max(0.15, density)) : 0.15;
  const perRef = COUNT_SPARSE + ((d - 0.15) / 0.85) * (COUNT_DENSE - COUNT_SPARSE);
  const area = Math.max(0, width) * Math.max(0, height);
  if (!Number.isFinite(area) || area <= 0) return 0;
  return Math.round(Math.min(COUNT_CEIL, Math.max(COUNT_FLOOR, perRef * (area / REF_AREA))));
}

/** Ellipse-normalised distance: 0 at the centre, 1 on the ellipse with radii rx/ry, >1 outside. */
export function ellipseNorm(dx: number, dy: number, rx: number, ry: number): number {
  if (!(rx > 0) || !(ry > 0)) return Number.POSITIVE_INFINITY;
  return Math.hypot(dx / rx, dy / ry);
}

/** 0 at/outside the reaction zone edge, rising linearly to 1 at the cloud centre. */
export function proximity(dNorm: number): number {
  if (!(dNorm < ZONE)) return 0;
  return clamp01(1 - dNorm / ZONE);
}

/** Target expansion: 1 outside the zone, 1.15 at its edge … 1.20 at the centre. */
export function scaleTarget(dNorm: number): number {
  if (!(dNorm < ZONE)) return 1;
  return SCALE_MIN + (SCALE_MAX - SCALE_MIN) * proximity(dNorm);
}

/** Target micro-vibration amplitude in px: 0 outside the zone, 1 at its edge … 2.5 at the centre. */
export function vibrationTarget(dNorm: number): number {
  if (!(dNorm < ZONE)) return 0;
  return AMP_MIN + (AMP_MAX - AMP_MIN) * proximity(dNorm);
}

/**
 * Exponential easing toward a target: `cur += (target - cur) * k` per 60 Hz frame.
 * `frames` = elapsed time in 60 Hz frames, so the feel is identical at 60/120/144 Hz.
 */
export function easeToward(cur: number, target: number, k: number = EASE, frames: number = 1): number {
  const f = frames === 1 ? k : 1 - Math.pow(1 - k, Math.max(0, frames));
  const next = cur + (target - cur) * f;
  return Math.abs(target - next) < 1e-4 ? target : next;
}

/** FNV-1a string hash → uint32 seed. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Small deterministic PRNG (mulberry32), uniform in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Particle {
  /** Home position in the unit disc (|u| ≤ 1); multiplied by the ellipse radii at draw time. */
  ux: number;
  uy: number;
  /** |u| */
  r: number;
  /** Base opacity, 0.25–0.95. */
  alpha: number;
  /** Visual diameter in CSS px. */
  size: number;
  /** Idle drift: amplitude (1–2.5 px), two angular frequencies (rad/s), four phases. */
  amp: number;
  f1: number;
  f2: number;
  p1: number;
  p2: number;
  p3: number;
  p4: number;
  /** Micro-vibration: angular frequency (rad/s), phases, per-particle gain (0.7–1). */
  wf: number;
  v1: number;
  v2: number;
  vk: number;
  /** Turns orange when the cloud is accented. */
  accent: boolean;
  /** Materialise: start spread (×radius), swirl angle (rad), stagger delay (0..MAT_STAGGER). */
  spread: number;
  swirl: number;
  delay: number;
  /** 0..1 fade used when the particle count changes. Mutable sim state. */
  presence: number;
}

/** Gaussian falloff of the fog: dense centre, soft fringe, nothing beyond the ellipse. */
export const SIGMA = 0.43;
export const MAT_STAGGER = 0.3;
const TAU = Math.PI * 2;

/** Particle `index` of the cloud with seed `seed`: the same index always yields the same particle. */
export function makeParticle(seed: number, index: number): Particle {
  const rnd = mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  // Truncated 2-D Gaussian (Box–Muller radius, rejection outside the unit disc).
  let r = 2;
  for (let i = 0; i < 8 && r > 1; i++) r = SIGMA * Math.sqrt(-2 * Math.log(1 - rnd() * 0.999999));
  if (r > 1) r = rnd();
  const th = rnd() * TAU;
  const fringe = Math.pow(r, 1.5);
  return {
    ux: Math.cos(th) * r,
    uy: Math.sin(th) * r,
    r,
    alpha: ALPHA_MIN + (ALPHA_MAX - ALPHA_MIN) * rnd() * (1 - 0.55 * fringe),
    size: (1 + 1.7 * Math.pow(rnd(), 2.2)) * (1 - 0.22 * r),
    amp: AMP_MIN + (AMP_MAX - AMP_MIN) * rnd(),
    f1: TAU * (0.07 + 0.13 * rnd()),
    f2: TAU * (0.21 + 0.2 * rnd()),
    p1: rnd() * TAU,
    p2: rnd() * TAU,
    p3: rnd() * TAU,
    p4: rnd() * TAU,
    wf: TAU * (9 + 7 * rnd()),
    v1: rnd() * TAU,
    v2: rnd() * TAU,
    vk: 0.7 + 0.3 * rnd(),
    accent: rnd() < ACCENT_SHARE,
    spread: 1.22 + 0.3 * rnd() + 0.1 * r,
    swirl: (rnd() - 0.5) * 0.7,
    delay: MAT_STAGGER * (0.65 * r + 0.35 * rnd()),
    presence: 0,
  };
}

/** Per-particle materialise progress 0..1 from the cloud's progress `m` and the particle's stagger delay. */
export function materializeProgress(m: number, delay: number): number {
  return clamp01((m - delay) / (1 - MAT_STAGGER));
}

/** Ease-in-out used for the condensing motion. */
export const smoothstep = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/**
 * Keeps the *visual* radius continuous when the box size prop changes.
 * `factor` is the current layout factor (drawn radius / target radius); `prevVisual` and `nextVisual` are the
 * on-screen box sizes before and after the change. A FLIP/layout animation keeps the on-screen size (factor
 * unchanged, the transform does the work); a plain prop change jumps it (factor absorbs the jump and eases to 1).
 */
export function retargetFactor(factor: number, prevVisual: number, nextVisual: number): number {
  if (!(prevVisual > 0) || !(nextVisual > 0)) return 1;
  return Math.min(6, Math.max(1 / 6, (factor * prevVisual) / nextVisual));
}
