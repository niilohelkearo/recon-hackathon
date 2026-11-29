// Stakeholder agents (incentive-driven) and the internal-tension detector. No scenario names here.
import { applyEffects, checkAll, clone, targetGap, utility, utilityDelta, type Rng } from "./state";
import type { ActorDef, ReactionDef, Scenario, Tension, WorldState } from "./types";

export interface ReactionChoice {
  actor: ActorDef;
  reaction: ReactionDef | null;
  /** Share of the chosen option among the actor's options (softmax over incentive gains). */
  likelihood: number;
  pressure: number;
  options: { id: string; gain: number; p: number }[];
}

const TEMPERATURE = 0.35;
const LOSS_AVERSION = 1.5;

/**
 * Expected gain of a reaction for the actor itself: apply its effects (range midpoints, delays collapsed)
 * to a copy of the world, recompute the model, and measure the actor's own utility change.
 * This is where incentives drive behaviour: change a weight and a different reaction wins.
 */
export function reactionGain(sc: Scenario, s: WorldState, actorId: string, r: ReactionDef): number {
  const def = sc.actors.find((a) => a.id === actorId);
  if (r.exit && def) return (r.bias ?? 0) + targetGap(s, def) - (r.cost ?? 0);
  if (r.gainFrom) return (s.v[r.gainFrom] ?? 0) + (r.bias ?? 0) - (r.cost ?? 0);
  const t = clone(s);
  applyEffects(t, r.effects, "mid", r.id, true);
  sc.model(t);
  return utility(t, actorId) - utility(s, actorId) + (r.bias ?? 0) - (r.cost ?? 0);
}

/** Pressure on an actor: fresh losses (weighted by loss aversion) plus unmet targets. */
export function pressureOn(def: ActorDef, before: WorldState, now: WorldState, withTargets = true): number {
  const d = utilityDelta(before, now, def.id).total;
  return (d < 0 ? -d * LOSS_AVERSION : 0) + (withTargets ? targetGap(now, def) : 0);
}

/** `withTargets` false = react only to fresh losses (used for the second wave). */
export function chooseReaction(sc: Scenario, def: ActorDef, before: WorldState, now: WorldState, rng: Rng | null, withTargets = true): ReactionChoice {
  const pressure = pressureOn(def, before, now, withTargets);
  const st = now.actors[def.id];
  const options: { id: string; gain: number; p: number }[] = [];
  if (!st?.active || pressure < def.threshold) return { actor: def, reaction: null, likelihood: 1, pressure, options };
  const eligible = def.reactions.filter((r) => checkAll(now, r.when) && now.quarter - (st.last[r.id] ?? -99) >= (r.cooldown ?? 2));
  const gains = eligible.map((r) => reactionGain(sc, now, def.id, r));
  // "Do nothing" has gain 0; reactions that would hurt the actor are unlikely but possible (bounded rationality).
  const all = [0, ...gains];
  const mx = Math.max(...all);
  const ex = all.map((g) => Math.exp((g - mx) / TEMPERATURE));
  const z = ex.reduce((a, b) => a + b, 0);
  const ps = ex.map((e) => e / z);
  options.push({ id: "none", gain: 0, p: ps[0] });
  eligible.forEach((r, i) => options.push({ id: r.id, gain: gains[i], p: ps[i + 1] }));
  let pick = 0;
  if (rng) {
    let x = rng();
    for (pick = 0; pick < ps.length - 1; pick++) {
      x -= ps[pick];
      if (x < 0) break;
    }
  } else pick = ps.indexOf(Math.max(...ps));
  return { actor: def, reaction: pick === 0 ? null : eligible[pick - 1], likelihood: ps[pick], pressure, options };
}

/**
 * Internal tensions are detected, not scripted: a change that raises one internal actor's utility and
 * lowers another's (beyond the threshold) on overlapping concerns creates a tension between them.
 */
export function detectTensions(sc: Scenario, before: WorldState, after: WorldState, cause: string, threshold = 0.6): Tension[] {
  const internal = sc.actors.filter((a) => a.group === "internal" && after.actors[a.id]?.active);
  const deltas = internal.map((a) => ({ a, d: utilityDelta(before, after, a.id) }));
  const out: Tension[] = [];
  for (const g of deltas) {
    if (g.d.total <= threshold) continue;
    for (const l of deltas) {
      if (l === g || l.d.total >= -threshold) continue;
      const severity = Math.min(3, Math.min(g.d.total, -l.d.total) * ((g.a.influence + l.a.influence) / 2));
      if (severity < 0.25) continue;
      const vars = [...Object.entries(g.d.by).filter(([, x]) => x > 0), ...Object.entries(l.d.by).filter(([, x]) => x < 0)]
        .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
        .map(([k]) => k)
        .filter((k, i, arr) => arr.indexOf(k) === i)
        .slice(0, 3);
      out.push({ id: [g.a.id, l.a.id].sort().join("|"), a: g.a.id, b: l.a.id, cause, severity, vars, since: after.quarter, updated: after.quarter });
    }
  }
  return out;
}

/** Merge new tensions into the state (stronger one wins per pair) and age the others. */
export function mergeTensions(s: WorldState, fresh: Tension[]) {
  for (const t of fresh) {
    const old = s.tensions.find((x) => x.id === t.id);
    if (!old) s.tensions.push(t);
    else if (t.severity > old.severity * 1.15) Object.assign(old, { a: t.a, b: t.b, severity: t.severity, cause: t.cause, vars: t.vars, updated: t.updated });
  }
}

/** Quarter-end: tensions cost alignment/speed; they fade unless the losing side is still under pressure. */
export function ageTensions(sc: Scenario, s: WorldState) {
  for (const t of s.tensions) {
    for (const e of sc.tensionCost) applyEffects(s, [{ ...e, value: Number(e.value) * t.severity }], "mid", `tension:${t.id}`, true);
    const loser = sc.actors.find((a) => a.id === t.b);
    const stillUnmet = loser ? targetGap(s, loser) > loser.threshold : false;
    const bothActive = s.actors[t.a]?.active && s.actors[t.b]?.active;
    t.severity = bothActive ? t.severity * (stillUnmet ? 0.85 : 0.5) : 0;
  }
  s.tensions = s.tensions.filter((t) => t.severity >= 0.2);
}
