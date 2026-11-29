// World state helpers: seeded RNG, paths, conditions, effects, utility. Pure functions, no scenario names.
import type { ActorDef, Cond, Effect, Pending, Scenario, WorldState } from "./types";

// ---------- RNG (mulberry32 over a string hash; same key = same stream) ----------
export type Rng = () => number;
export function hash(...parts: (string | number)[]): number {
  let h = 2166136261 >>> 0;
  for (const ch of parts.join("\u001f")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
export function rngFor(...parts: (string | number)[]): Rng {
  let a = hash(...parts) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- state ----------
export function initialState(sc: Scenario): WorldState {
  bindScenario(sc);
  const s: WorldState = {
    quarter: 0,
    v: { ...sc.initial.v },
    flags: [...sc.initial.flags],
    actors: {},
    pending: [],
    tensions: [],
    decided: [],
    log: [],
  };
  for (const a of sc.actors) s.actors[a.id] = { active: a.active !== false, w: { ...a.incentives }, last: {}, u0: 0 };
  sc.model(s);
  for (const a of sc.actors) s.actors[a.id].u0 = utility(s, a.id);
  return s;
}

export function clone(s: WorldState): WorldState {
  const actors: WorldState["actors"] = {};
  for (const [k, a] of Object.entries(s.actors)) actors[k] = { active: a.active, w: { ...a.w }, last: { ...a.last }, u0: a.u0 };
  return {
    quarter: s.quarter,
    v: { ...s.v },
    flags: [...s.flags],
    actors,
    pending: s.pending.map((p) => ({ ...p })),
    tensions: s.tensions.map((t) => ({ ...t, vars: [...t.vars] })),
    decided: [...s.decided],
    log: [...s.log],
  };
}

let SCALES: Record<string, number> = {};
let BOUNDS: Record<string, { min?: number; max?: number }> = {};
export function bindScenario(sc: Scenario) {
  SCALES = Object.fromEntries(sc.vars.map((d) => [d.id, d.scale]));
  BOUNDS = Object.fromEntries(sc.vars.map((d) => [d.id, { min: d.min, max: d.max }]));
}

export const hasFlag = (s: WorldState, f: string) => s.flags.includes(f);
export function setFlag(s: WorldState, f: string, on: boolean) {
  const i = s.flags.indexOf(f);
  if (on && i < 0) s.flags.push(f);
  if (!on && i >= 0) s.flags.splice(i, 1);
}

function clampVar(id: string, x: number): number {
  const b = BOUNDS[id];
  if (!b) return x;
  if (b.min !== undefined && x < b.min) return b.min;
  if (b.max !== undefined && x > b.max) return b.max;
  return x;
}

export function readPath(s: WorldState, path: string): number | boolean {
  if (path.startsWith("flag:")) return hasFlag(s, path.slice(5));
  if (path.startsWith("actor:")) {
    const [id, field, varId] = splitActor(path);
    const a = s.actors[id];
    if (!a) return 0;
    if (field === "active") return a.active;
    return a.w[varId ?? ""] ?? 0;
  }
  return s.v[path] ?? 0;
}
function splitActor(path: string): [string, string, string | undefined] {
  const rest = path.slice(6);
  const dot = rest.indexOf(".");
  const id = rest.slice(0, dot);
  const tail = rest.slice(dot + 1);
  if (tail === "active") return [id, "active", undefined];
  return [id, "w", tail.slice(2)];
}

/** Apply one resolved effect now. */
export function applyNow(s: WorldState, path: string, op: "add" | "mul" | "set", value: number | boolean) {
  if (path.startsWith("flag:")) return setFlag(s, path.slice(5), Boolean(value));
  if (path.startsWith("actor:")) {
    const [id, field, varId] = splitActor(path);
    const a = s.actors[id];
    if (!a) return;
    if (field === "active") a.active = Boolean(value);
    else if (varId) a.w[varId] = combine(a.w[varId] ?? 0, op, Number(value));
    return;
  }
  s.v[path] = clampVar(path, combine(s.v[path] ?? 0, op, Number(value)));
}
const combine = (x: number, op: "add" | "mul" | "set", v: number) => (op === "add" ? x + v : op === "mul" ? x * v : v);

/** Resolve a (possibly ranged) effect with the run's RNG. `mid` uses the range midpoint (expectations). */
export function resolve(e: Effect, rng: Rng | "mid"): number | boolean {
  if (typeof e.value === "boolean" || typeof e.value === "number") return e.value;
  const [lo, hi] = e.value;
  return rng === "mid" ? (lo + hi) / 2 : lo + (hi - lo) * rng();
}

/** Apply effects: immediate ones now, delayed ones into the pending queue. */
export function applyEffects(s: WorldState, effects: Effect[], rng: Rng | "mid", source: string, ignoreDelay = false) {
  for (const e of effects) {
    const value = resolve(e, rng);
    const op = e.op ?? (typeof e.value === "boolean" ? "set" : "add");
    const delay = ignoreDelay ? 0 : (e.delay ?? 0);
    if (delay > 0) s.pending.push({ due: s.quarter + delay, path: e.path, op, value, source, note: e.note } satisfies Pending);
    else applyNow(s, e.path, op, value);
  }
}

export function landDue(s: WorldState): Pending[] {
  const due = s.pending.filter((p) => p.due <= s.quarter);
  s.pending = s.pending.filter((p) => p.due > s.quarter);
  for (const p of due) applyNow(s, p.path, p.op, p.value);
  return due;
}

// ---------- conditions ----------
export function check(s: WorldState, c: Cond): boolean {
  if ("has" in c) return hasFlag(s, c.has);
  if ("lacks" in c) return !hasFlag(s, c.lacks);
  if ("anyFlag" in c) return c.anyFlag.some((f) => hasFlag(s, f));
  if ("active" in c) return Boolean(s.actors[c.active]?.active);
  if ("decided" in c) return s.decided.includes(c.decided);
  const x = Number(readPath(s, c.path));
  return (c.gte === undefined || x >= c.gte) && (c.lte === undefined || x <= c.lte);
}
export const checkAll = (s: WorldState, cs: Cond[] = []) => cs.every((c) => check(s, c));

// ---------- utility (incentives) ----------
/** An actor's utility = Σ weight × value / scale over the variables it is rewarded on. */
export function utility(s: WorldState, actorId: string): number {
  const a = s.actors[actorId];
  if (!a) return 0;
  let u = 0;
  for (const [k, w] of Object.entries(a.w)) u += (w * (s.v[k] ?? 0)) / (SCALES[k] ?? 1);
  return u;
}

/** Per-variable contributions to an actor's utility change between two states. */
export function utilityDelta(before: WorldState, after: WorldState, actorId: string): { total: number; by: Record<string, number> } {
  const a = after.actors[actorId] ?? before.actors[actorId];
  const by: Record<string, number> = {};
  let total = 0;
  for (const [k, w] of Object.entries(a?.w ?? {})) {
    const d = (w * ((after.v[k] ?? 0) - (before.v[k] ?? 0))) / (SCALES[k] ?? 1);
    if (Math.abs(d) > 1e-9) by[k] = d;
    total += d;
  }
  return { total, by };
}

/** Unmet aspiration levels, in utility units. */
export function targetGap(s: WorldState, def: ActorDef): number {
  let gap = 0;
  for (const [k, t] of Object.entries(def.targets ?? {})) {
    const x = s.v[k] ?? 0;
    const sc = SCALES[k] ?? 1;
    if (t.gte !== undefined && x < t.gte) gap += (t.gte - x) / sc;
    if (t.lte !== undefined && x > t.lte) gap += (x - t.lte) / sc;
  }
  return gap;
}

export function capsAverage(sc: Scenario, s: WorldState): number {
  const caps = sc.vars.filter((d) => d.group === "capabilities");
  return caps.reduce((a, d) => a + (s.v[d.id] ?? 0), 0) / Math.max(1, caps.length);
}

export function quarterLabel(sc: Scenario, quarter: number): string {
  const idx = sc.startQuarter.q - 1 + quarter;
  return `Q${(idx % 4) + 1} ${sc.startQuarter.year + Math.floor(idx / 4)}`;
}
