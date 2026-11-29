// One decision step: feasibility → many seeded runs of the quarter → settle on the representative run.
// The Game Director role lives here: it orders the waves, collects causal links and enforces lead times.
import { ageTensions, chooseReaction, detectTensions, mergeTensions } from "./actors";
import { applyEffects, bindScenario, capsAverage, check, checkAll, clone, landDue, rngFor, type Rng } from "./state";
import type { Basis, Cond, DecisionDef, Effect, Occurrence, Scenario, StepResult, WorldState } from "./types";

export const RUNS = 160;
export const MIN_SHARE = 0.08;
const LOG_KEEP = 80;

export function describeCond(sc: Scenario, c: Cond): string {
  if (c.why) return c.why;
  if ("has" in c) return `Requires: ${c.has}`;
  if ("lacks" in c) return `Not possible while: ${c.lacks}`;
  if ("anyFlag" in c) return `Requires one of: ${c.anyFlag.join(", ")}`;
  if ("active" in c) return `Requires: ${sc.actors.find((a) => a.id === c.active)?.name ?? c.active}`;
  if ("decided" in c) return `Requires the decision: ${sc.decisions.find((d) => d.id === c.decided)?.title ?? c.decided}`;
  const label = sc.vars.find((v) => v.id === c.path)?.label ?? c.path;
  return c.gte !== undefined ? `Requires ${label} ≥ ${c.gte}` : `Requires ${label} ≤ ${c.lte}`;
}

export interface Blocker {
  why: string;
  cond?: Cond;
  kind: "decided" | "excluded" | "requires";
}

/** Structured reasons why a decision cannot be taken now. Legal and organisational prerequisites gate decisions. */
export function blockers(sc: Scenario, s: WorldState, d: DecisionDef): Blocker[] {
  const out: Blocker[] = [];
  if (d.once !== false && s.decided.includes(d.id)) out.push({ why: "Already decided on this path", kind: "decided" });
  for (const f of d.excludes ?? []) if (s.flags.includes(f)) out.push({ why: `Ruled out by an earlier commitment (${f.replace(/_/g, " ")})`, kind: "excluded" });
  for (const c of d.requires ?? []) if (!check(s, c)) out.push({ why: describeCond(sc, c), cond: c, kind: "requires" });
  return out;
}

/** Why a decision cannot be taken now (empty = feasible). */
export function feasibility(sc: Scenario, s: WorldState, d: DecisionDef): string[] {
  return blockers(sc, s, d).map((b) => b.why);
}

/** Decisions whose effects would satisfy a blocking condition (the way to unlock it). */
export function unlockers(sc: Scenario, c: Cond): string[] {
  const sets = (d: DecisionDef, path: string) => d.effects.some((e) => e.path === path && e.value === true);
  return sc.decisions
    .filter((d) => {
      if ("has" in c) return sets(d, `flag:${c.has}`);
      if ("anyFlag" in c) return c.anyFlag.some((f) => sets(d, `flag:${f}`));
      if ("active" in c) return sets(d, `actor:${c.active}.active`);
      if ("path" in c && c.gte !== undefined) return d.effects.some((e) => e.path === c.path && (Array.isArray(e.value) ? e.value[1] > 0 : Number(e.value) > 0) && (e.op ?? "add") === "add");
      return false;
    })
    .map((d) => d.id);
}

export const MAX_PACKAGE = 3;

export interface PackagePlan {
  /** Decisions that can be taken, in order. */
  ok: string[];
  skipped: { id: string; why: string }[];
  load: number;
  /** Load the organisation can absorb this quarter (Infinity when the scenario does not model it). */
  capacity: number;
  excess: number;
}

export const toIds = (x: string | string[] | null | undefined): string[] => (x == null ? [] : Array.isArray(x) ? x : [x]);

/**
 * A package is applied in the order chosen; each decision is checked against the state after the previous ones
 * of the same quarter. Immediate effects count, delayed ones do not (a subsidiary still takes a quarter).
 */
export function packagePlan(sc: Scenario, s: WorldState, ids: string[]): PackagePlan {
  bindScenario(sc);
  const cur = clone(s);
  const ok: string[] = [];
  const skipped: PackagePlan["skipped"] = [];
  for (const id of ids) {
    const d = sc.decisions.find((x) => x.id === id);
    if (!d) { skipped.push({ id, why: "Unknown decision" }); continue; }
    const why = ok.includes(id) ? ["Already in this package"] : feasibility(sc, cur, d);
    if (why.length) { skipped.push({ id, why: why[0] }); continue; }
    applyEffects(cur, d.effects, "mid", d.id);
    cur.decided.push(d.id);
    sc.model(cur);
    ok.push(id);
  }
  const load = ok.reduce((a, id) => a + (sc.decisions.find((d) => d.id === id)?.load ?? 1), 0);
  const capacity = sc.capacity ? Math.max(0, sc.capacity.of(s)) : Infinity;
  return { ok, skipped, load, capacity, excess: ok.length > 1 ? Math.max(0, load - capacity) : 0 };
}

const scaled = (effects: Effect[], k: number): Effect[] =>
  effects.map((e) => (typeof e.value === "boolean" || e.op === "set" ? e : { ...e, value: Array.isArray(e.value) ? ([e.value[0] * k, e.value[1] * k] as [number, number]) : e.value * k }));

interface Run {
  state: WorldState;
  keys: Set<string>;
}

function pushLog(s: WorldState, e: WorldState["log"][number]) {
  s.log.push(e);
  if (s.log.length > LOG_KEEP) s.log.splice(0, s.log.length - LOG_KEEP);
}

/** Simulate one quarter once. `decision` null = continue without a new decision. */
export function runQuarter(sc: Scenario, parent: WorldState, decision: DecisionDef | DecisionDef[] | null, rng: Rng | null, force?: string, excess = 0): Run {
  const keys = new Set<string>();
  const r: Rng | "mid" = rng ?? "mid";
  const start = clone(parent);
  const s = clone(parent);
  s.quarter += 1;
  const decs = decision == null ? [] : Array.isArray(decision) ? decision : [decision];
  for (const d of decs) {
    const before = clone(s);
    applyEffects(s, d.effects, r, d.id);
    s.decided.push(d.id);
    pushLog(s, { quarter: s.quarter, kind: "decision", refId: d.id, text: d.title });
    sc.model(s);
    // Tensions are attributed to the decision itself (not to earlier decisions landing this quarter).
    mergeTensions(s, detectTensions(sc, before, s, d.title));
  }
  if (decs.length > 1) mergeTensions(s, detectTensions(sc, start, s, decs.map((d) => d.title).join(" + ")));
  // Too many initiatives at once: capacity is used up, and execution problems become more likely.
  if (excess > 0 && sc.capacity) {
    applyEffects(s, scaled(sc.capacity.overload, excess), r, "overload");
    const ev = sc.capacity.eventId ? sc.events.find((e) => e.id === sc.capacity!.eventId) : undefined;
    if (ev) {
      const chance = Math.min(0.9, (sc.capacity.chancePerUnit ?? 0.3) * excess);
      if (force === `event:${ev.id}` || (rng ? rng() < chance : chance >= 0.5)) {
        applyEffects(s, ev.effects, r, `event:${ev.id}`);
        keys.add(`event:${ev.id}`);
        pushLog(s, { quarter: s.quarter, kind: "event", refId: ev.id, text: ev.title, likelihood: chance, basis: ev.basis });
      }
    }
    sc.model(s);
  }
  for (const p of landDue(s)) if (p.note) pushLog(s, { quarter: s.quarter, kind: "landed", refId: p.source, text: p.note });
  sc.model(s);
  const afterDecision = clone(s);

  // Waves: wave 1 reacts to the decision quarter, wave 2 to what wave 1 did (max 2 waves).
  const reacted = new Set<string>();
  const order = [...sc.actors];
  if (rng) order.sort(() => rng() - 0.5);
  for (const [wave, base] of [[1, start], [2, afterDecision]] as const) {
    for (const def of order) {
      if (reacted.has(def.id)) continue;
      // Wave 2: only actors hurt by what happened in wave 1 (no second roll on standing targets).
      const ch = chooseReaction(sc, def, base, s, rng, wave === 1);
      const fr = force?.startsWith(`reaction:${def.id}.`) ? def.reactions.find((x) => `reaction:${def.id}.${x.id}` === force) : undefined;
      const forced = Boolean(fr && s.actors[def.id]?.active && checkAll(s, fr.when));
      const reaction = forced ? fr! : ch.reaction;
      if (!reaction) continue;
      reacted.add(def.id);
      const before = clone(s);
      applyEffects(s, reaction.effects, r, `${def.id}.${reaction.id}`);
      s.actors[def.id].last[reaction.id] = s.quarter;
      sc.model(s);
      if (def.group === "internal") mergeTensions(s, detectTensions(sc, before, s, `${def.name}: ${reaction.label}`));
      keys.add(`reaction:${def.id}.${reaction.id}`);
      pushLog(s, { quarter: s.quarter, kind: "reaction", actorId: def.id, refId: reaction.id, text: `${def.name}: ${reaction.label}`, likelihood: forced ? undefined : ch.likelihood, basis: "model" });
    }
    if (wave === 2) break;
  }

  for (const ev of sc.events) {
    if (ev.id === sc.capacity?.eventId) continue;
    if (!checkAll(s, ev.when)) continue;
    const hit = force === `event:${ev.id}` || (rng && ev.rate > 0 ? rng() < ev.rate : false);
    if (!hit) continue;
    applyEffects(s, ev.effects, r, `event:${ev.id}`);
    keys.add(`event:${ev.id}`);
    pushLog(s, { quarter: s.quarter, kind: "event", refId: ev.id, text: ev.title, likelihood: ev.rate, basis: ev.basis });
  }
  sc.model(s);
  for (const t of s.tensions) {
    if (t.updated !== s.quarter) continue;
    keys.add(`tension:${t.id}`);
    const a = sc.actors.find((x) => x.id === t.a)?.name ?? t.a;
    const b = sc.actors.find((x) => x.id === t.b)?.name ?? t.b;
    pushLog(s, { quarter: s.quarter, kind: "tension", refId: t.id, text: `Tension: ${a} gains, ${b} loses (${t.cause})`, basis: "model" });
  }
  ageTensions(sc, s);
  sc.close(s);
  sc.model(s);
  return { state: s, keys };
}

function quantile(xs: number[], q: number): number {
  const a = [...xs].sort((x, y) => x - y);
  const i = (a.length - 1) * q;
  const lo = Math.floor(i);
  return a[lo] + (a[Math.min(a.length - 1, lo + 1)] - a[lo]) * (i - lo);
}

export interface StepOutput {
  state: WorldState;
  result: Omit<StepResult, "findings" | "options" | "headline">;
  runs: Run[];
}

/**
 * Run the quarter RUNS times with common random numbers (same seed per parent and run index, so two
 * decisions from the same state differ by the decision, not by luck), then settle on the medoid run.
 */
export function step(sc: Scenario, parent: WorldState, decisionId: string | string[] | null, seed: string, parentKey: string, opts: { runs?: number; force?: string } = {}): StepOutput {
  bindScenario(sc);
  const ids = toIds(decisionId);
  for (const id of ids) if (!sc.decisions.some((d) => d.id === id)) throw new Error(`Unknown decision ${id}`);
  const plan = ids.length > 1 ? packagePlan(sc, parent, ids) : { ok: ids, skipped: [], excess: 0 };
  const decision = plan.ok.map((id) => sc.decisions.find((d) => d.id === id)!);
  const excess = plan.excess;
  const n = opts.runs ?? RUNS;
  const runs: Run[] = [];
  for (let i = 0; i < n; i++) runs.push(runQuarter(sc, parent, decision, rngFor(seed, parentKey, i), undefined, excess));

  // Medoid: the actual run closest to the median on the scenario's key variables.
  const vars = sc.medoidVars;
  const med = vars.map((k) => quantile(runs.map((x) => x.state.v[k] ?? 0), 0.5));
  const iqr = vars.map((k) => Math.max(1e-6, quantile(runs.map((x) => x.state.v[k] ?? 0), 0.75) - quantile(runs.map((x) => x.state.v[k] ?? 0), 0.25)));
  let settledRun = 0;
  let best = Infinity;
  runs.forEach((x, i) => {
    const d = vars.reduce((a, k, j) => a + (((x.state.v[k] ?? 0) - med[j]) / iqr[j]) ** 2, 0);
    if (d < best) [best, settledRun] = [d, i];
  });
  if (opts.force) {
    // Stress test: the representative run among those where the forced occurrence happens.
    const withIt = runs.map((x, i) => [x, i] as const).filter(([x]) => x.keys.has(opts.force!));
    if (withIt.length) {
      best = Infinity;
      for (const [x, i] of withIt) {
        const d = vars.reduce((a, k, j) => a + (((x.state.v[k] ?? 0) - med[j]) / iqr[j]) ** 2, 0);
        if (d < best) [best, settledRun] = [d, i];
      }
    } else {
      runs[settledRun] = runQuarter(sc, parent, decision, rngFor(seed, parentKey, settledRun), opts.force, excess);
      runs[settledRun].keys.add(opts.force);
    }
  }

  const spread: StepResult["spread"] = {};
  for (const d of sc.vars.filter((x) => x.show !== false && x.group !== "hidden")) {
    const xs = runs.map((x) => x.state.v[d.id] ?? 0);
    spread[d.id] = { p10: quantile(xs, 0.1), p50: quantile(xs, 0.5), p90: quantile(xs, 0.9) };
  }

  const settled = runs[settledRun];
  const cash = (x: Run) => x.state.v[sc.medoidVars[0]] ?? 0;
  const caps = (x: Run) => capsAverage(sc, x.state);
  const allKeys = new Set(runs.flatMap((x) => [...x.keys]));
  const occurrences: Occurrence[] = [];
  for (const key of allKeys) {
    const withK = runs.filter((x) => x.keys.has(key));
    const without = runs.filter((x) => !x.keys.has(key));
    const share = withK.length / runs.length;
    const mean = (xs: Run[], f: (x: Run) => number) => (xs.length ? xs.reduce((a, x) => a + f(x), 0) / xs.length : NaN);
    const impactCash = without.length ? mean(withK, cash) - mean(without, cash) : 0;
    const impactCaps = without.length ? mean(withK, caps) - mean(without, caps) : 0;
    occurrences.push({ ...describeKey(sc, key), key, share, impactCash, impactCaps, inSettled: settled.keys.has(key), minor: share < MIN_SHARE });
  }
  occurrences.sort((a, b) => Math.abs(b.impactCash) + Math.abs(b.impactCaps) / 5 - (Math.abs(a.impactCash) + Math.abs(a.impactCaps) / 5));
  return { state: settled.state, runs, result: { decisionId: plan.ok.join("+") || (ids.length ? ids.join("+") : "continue"), decisionIds: plan.ok, skipped: plan.skipped, runs: n, settledRun, occurrences, spread } };
}

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

function describeKey(sc: Scenario, key: string): Omit<Occurrence, "key" | "share" | "impactCash" | "impactCaps" | "inSettled"> {
  const [kind, rest] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const label = (id: string) => sc.vars.find((v) => v.id === id)?.label.toLowerCase() ?? id;
  if (kind === "reaction") {
    const [aid, rid] = rest.split(".");
    const a = sc.actors.find((x) => x.id === aid)!;
    const r = a.reactions.find((x) => x.id === rid)!;
    return { kind: "reaction", actorId: aid, title: `${a.name}: ${r.label}`, basis: "model" as Basis, signal: r.signal, topics: [...(r.topics ?? []), ...(a.topics ?? [])], why: `${a.name} is rewarded on ${lowerFirst(a.incentiveNote)}; this option scores best for it on ${Object.keys(a.incentives).length ? Object.keys(a.incentives).map(label).slice(0, 2).join(" and ") : "its own net benefit"}.` };
  }
  if (kind === "event") {
    const e = sc.events.find((x) => x.id === rest)!;
    if (e.wildcard) return { kind: "event", title: e.title, basis: "assumption", signal: e.signal, topics: e.topics, wildcard: true, why: `Wild card (assumed ${Math.round(e.rate * 100)} % per quarter)${e.why ? `: ${lowerFirst(e.why)}` : ""}.` };
    if (e.id === sc.capacity?.eventId) return { kind: "event", title: e.title, basis: e.basis, signal: e.signal, topics: e.topics, why: "More initiatives this quarter than the organisation can execute; the excess makes this likely." };
    return { kind: "event", title: e.title, basis: e.basis, signal: e.signal, topics: e.topics, why: e.source ? `Base rate from ${e.source}.` : `Assumed rate ${Math.round(e.rate * 100)} % per quarter.` };
  }
  const [a, b] = rest.split("|").map((id) => sc.actors.find((x) => x.id === id)!);
  return { kind: "tension", actorId: b.id, title: `Internal tension: ${a.name} ↔ ${b.name}`, basis: "model", topics: [...new Set([...(a.topics ?? []), ...(b.topics ?? [])])], why: `Their incentives pull apart: ${a.name} — ${lowerFirst(a.incentiveNote)}; ${b.name} — ${lowerFirst(b.incentiveNote)}. One side gains from the move, the other loses.` };
}
