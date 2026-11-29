// Pure geometry of the cinematic stage (PROMPT_UI_CINEMATIC §5A, §5B): the round-table ring seen slightly
// from above, the top slot, the flanking history slots, and the blend between "on the ring" and "in a slot"
// that drives the phase transition. No React, no DOM: everything here is unit-tested.

export const TAU = Math.PI * 2;

export interface Pose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  /** px of blur (depth of field: the back of the table is softer). */
  blur: number;
  z: number;
  /** cos θ: 1 = front edge of the table, -1 = far side. */
  depth: number;
}

export interface RingDims {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Viewport scale of the clouds (1 at a 1440 px wide screen). */
  k: number;
}

export interface StageLayout {
  w: number;
  h: number;
  cx: number;
  topY: number;
  topW: number;
  topH: number;
  topScale: number;
  flankDx: number;
  ring: RingDims;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mod = (i: number, n: number) => ((i % n) + n) % n;

/** Everything in the centre column is placed from its measured size. */
export function stageLayout(w: number, h: number): StageLayout {
  const k = clamp(w / 836, 0.9, 1.22);
  const topW = Math.min(520, w * 0.58);
  return {
    w,
    h,
    cx: w / 2,
    topY: clamp(h * 0.165, 128, 190),
    topW,
    topH: 190,
    topScale: clamp(k, 1, 1.12),
    flankDx: topW / 2 + clamp((w - topW) / 4, 78, 176),
    ring: { cx: w / 2, cy: h * 0.612, rx: clamp(w * 0.34, 240, 440), ry: clamp(h * 0.133, 92, 140), k },
  };
}

/** Angle of ring slot `index` when the ring is rotated by `rot` slots (rot may be fractional mid-spin). */
export function ringAngle(index: number, rot: number, count: number): number {
  return ((index - rot) * TAU) / Math.max(1, count);
}

/**
 * Projection of a point of the table edge: x = Rx·sin θ, depth = cos θ, the front sits lower on screen than the
 * back (seen from above), and scale, opacity and sharpness fall off with depth.
 */
export function ringPose(theta: number, d: RingDims): Pose {
  const depth = Math.cos(theta);
  const near = (depth + 1) / 2; // 1 front … 0 back
  return {
    x: d.cx + d.rx * Math.sin(theta),
    y: d.cy + d.ry * depth,
    depth,
    scale: d.k * (0.5 + 0.5 * Math.pow(near, 1.6)),
    opacity: 0.3 + 0.7 * Math.pow(near, 1.4),
    blur: 2.4 * Math.pow(1 - near, 1.2),
    z: 100 + Math.round(near * 100),
  };
}

/**
 * Ring slots for options given best first: the best sits in front, the next ones alternate right and left of it,
 * so the weakest end up at the far side. Returns one slot index per option, all distinct, within 0..count-1.
 */
export function ringSlots(options: number, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < options && i < count; i++) {
    const step = Math.ceil(i / 2);
    out.push(i % 2 === 1 ? step : mod(-step, count));
  }
  return out;
}

/** The slot that is left over for the "Write your own decision" cloud (the far side when count is even). */
export function freeSlot(taken: number[], count: number): number {
  const half = Math.floor(count / 2);
  for (let d = 0; d < count; d++) {
    for (const c of [half + d, half - d]) {
      const i = mod(c, count);
      if (!taken.includes(i)) return i;
    }
  }
  return 0;
}

/** Rotation target that brings `index` to the front by the shortest way from the current rotation. */
export function nearestTurn(current: number, index: number, count: number): number {
  const base = Math.round(current);
  let delta = mod(index - base, count);
  if (delta > count / 2) delta -= count;
  return base + delta;
}

export const frontIndex = (rot: number, count: number) => mod(Math.round(rot), Math.max(1, count));

/** Cloud box from the relative weight: the likeliest option is a big fog, the least likely a small one. */
export function cloudBox(weight: number): { width: number; height: number } {
  const w = clamp(weight, 0, 1);
  return { width: Math.round(172 + 128 * w), height: Math.round(104 + 66 * w) };
}

export interface SlotTarget {
  x: number;
  y: number;
  scale: number;
}

export const topSlot = (l: StageLayout): SlotTarget => ({ x: l.cx, y: l.topY, scale: l.topScale });

/** Flanking history slots: even slots left, odd right; a second pair sits below the first. */
export function flankSlot(slot: number, count: number, l: StageLayout): SlotTarget {
  const side = slot % 2 === 0 ? -1 : 1;
  const row = Math.floor(slot / 2);
  const rows = Math.ceil(count / 2);
  const dy = rows > 1 ? (row === 0 ? -50 : 50) : -6;
  return { x: l.cx + side * l.flankDx, y: l.topY + dy, scale: 1 };
}

export interface ComposeInput {
  ring: Pose | null;
  slot: SlotTarget | null;
  /** 0 = on the ring, 1 = settled in its slot (top or flank). */
  p: number;
  /** 0 → 1 while the cloud dissolves. */
  out: number;
  /** 0 → 1 while the cloud condenses from fog. */
  enter: number;
  role: "ring" | "top" | "flank";
  cx: number;
}

/**
 * The pose of one cloud at one instant. A cloud that leaves the ring blends from its ring pose into its slot;
 * the chosen one swells a little mid-flight (camera push-in). Leaving clouds drift outward and fade; arriving
 * ones grow and fade in.
 */
export function composePose(a: ComposeInput): Pose {
  const p = clamp(a.p, 0, 1.2);
  let s: Pose;
  if (a.ring && (!a.slot || p <= 0)) s = { ...a.ring };
  else if (a.slot && (!a.ring || p >= 0.9995)) s = { x: a.slot.x, y: a.slot.y, scale: a.slot.scale, opacity: 1, blur: 0, z: a.role === "top" ? 320 : 40, depth: 1 };
  else if (a.ring && a.slot) {
    const arc = Math.sin(Math.PI * clamp(p, 0, 1));
    const lift = a.role === "top" ? 1 + 0.14 * arc : 1;
    // Siblings swing outward on their way up, clear of the chosen cloud that rises through the middle.
    const swing = a.role === "flank" ? Math.sign(a.slot.x - a.cx) * 22 * arc : 0;
    s = {
      x: lerp(a.ring.x, a.slot.x, p) + swing,
      y: lerp(a.ring.y, a.slot.y, p),
      scale: lerp(a.ring.scale, a.slot.scale, p) * lift,
      opacity: lerp(a.ring.opacity, 1, clamp(p, 0, 1)),
      blur: a.ring.blur * (1 - clamp(p, 0, 1)),
      z: a.role === "top" ? 320 : 40,
      depth: a.ring.depth,
    };
  } else s = { x: a.cx, y: 0, scale: 1, opacity: 0, blur: 0, z: 0, depth: 0 };

  const o = clamp(a.out, 0, 1);
  if (o > 0) {
    const side = Math.abs(s.x - a.cx) < 24 ? 0 : Math.sign(s.x - a.cx);
    s.x += side * 44 * o;
    s.y -= (a.role === "ring" ? 0 : 16) * o;
    s.scale *= a.role === "top" ? 1 + 0.1 * o : 1 - 0.14 * o;
    s.opacity *= 1 - o;
    s.blur += 2 * o;
  }
  const e = clamp(a.enter, 0, 1);
  if (e < 1) {
    s.scale *= 0.62 + 0.38 * e;
    s.opacity *= e;
  }
  return s;
}
