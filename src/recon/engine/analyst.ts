// AI Analyst (deterministic): decides which findings matter for THIS leadership team, using what its
// meeting records already cover. Relevance = impact × likelihood × (1 − coverage).
import { chooseReaction } from "./actors";
import { applyEffects, checkAll, clone, targetGap } from "./state";
import { blockers, feasibility, packagePlan, unlockers } from "./step";
import type { Cond, Coverage, DecisionDef, Finding, OptionView, Scenario, StepResult, WorldState } from "./types";

const DEPTH: Record<Coverage, number> = { thorough: 0.8, mentioned: 0.45, assumed_fine: 0.1 };
/** Not in the records is not the same as unknown to leadership: only a moderate novelty bonus. */
export const NOT_IN_RECORDS = 0.3;
export const MAX_INSIGHTS = 3;
/** Below this relevance score a finding is not worth leadership's attention. */
export const MIN_SCORE = 0.02;

export function coverage(sc: Scenario, topic: string): number {
  const hits = sc.records.flatMap((r) => r.topics.filter((t) => t.topic === topic));
  if (!hits.length) return NOT_IN_RECORDS;
  if (hits.some((h) => h.depth === "assumed_fine")) return DEPTH.assumed_fine;
  return Math.max(...hits.map((h) => DEPTH[h.depth]));
}

export function recordsLine(sc: Scenario, topics: string[]): string {
  const parts = [...new Set(topics)].slice(0, 3).map((topic) => {
    const name = sc.topics[topic] ?? topic;
    const hits = sc.records.flatMap((r) => r.topics.filter((t) => t.topic === topic).map((t) => ({ r, t })));
    if (!hits.length) return `${name}: not in the records`;
    const af = hits.find((h) => h.t.depth === "assumed_fine");
    if (af) return `${name}: assumed to be fine in ${af.r.title} (“${af.t.note}”)`;
    const th = hits.find((h) => h.t.depth === "thorough");
    if (th) return `${name}: discussed in depth in ${th.r.title}`;
    return `${name}: mentioned in ${hits.map((h) => h.r.title).join(", ")}`;
  });
  return parts.join(" · ");
}

/**
 * Does a decision address an occurrence? Directional, computed with the model, not by topic overlap:
 * a reaction becomes clearly less likely, an event's precondition disappears, or a tension's losing
 * side gets its unmet targets reduced (or one side leaves).
 */
export function addresses(sc: Scenario, state: WorldState, d: DecisionDef, key: string): boolean {
  const after = clone(state);
  applyEffects(after, d.effects, "mid", d.id, true);
  sc.model(after);
  const [kind, rest] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  if (kind === "reaction") {
    const [aid, rid] = rest.split(".");
    const def = sc.actors.find((a) => a.id === aid);
    if (!def) return false;
    const p = (s: WorldState) => chooseReaction(sc, def, s, s, null).options.find((o) => o.id === rid)?.p ?? 0;
    return p(after) < p(state) - 0.15;
  }
  if (kind === "event") {
    const ev = sc.events.find((e) => e.id === rest);
    return Boolean(ev && checkAll(state, ev.when) && !checkAll(after, ev.when));
  }
  const [a, b] = rest.split("|");
  if (!after.actors[a]?.active || !after.actors[b]?.active) return false;
  return [a, b].some((id) => {
    const def = sc.actors.find((x) => x.id === id);
    return def ? targetGap(after, def) < targetGap(state, def) - 0.3 : false;
  });
}

const fmtMoney = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)} M€`;

export function analyse(sc: Scenario, state: WorldState, result: Omit<StepResult, "findings" | "options" | "headline">, parent?: WorldState): Pick<StepResult, "findings" | "options" | "headline"> {
  const cashVar = sc.vars.find((v) => v.id === sc.medoidVars[0]);
  const cashScale = cashVar?.scale ?? 1;
  const cands: Finding[] = [];
  for (const o of result.occurrences) {
    const neg = o.impactCash < -0.08 || o.impactCaps < -0.8;
    const pos = o.impactCash > 0.08 || o.impactCaps > 0.8;
    if (!neg && !pos && o.kind !== "tension") continue;
    const cov = o.topics.length ? Math.min(...o.topics.map((t) => coverage(sc, t))) : NOT_IN_RECORDS;
    const impact = Math.abs(o.impactCash) / cashScale + Math.abs(o.impactCaps) / 5 + (o.kind === "tension" ? 0.3 : 0);
    cands.push({
      id: o.key,
      type: o.kind === "tension" ? "tension" : neg ? "risk" : "opportunity",
      headline: o.title,
      why: o.share >= 0.999 ? `${o.why} Happens in every simulated run of this quarter.` : `${o.why} Compared with runs where it does not happen: ${cashVar?.label.toLowerCase() ?? "cash"} ${fmtMoney(o.impactCash)}, capabilities ${o.impactCaps >= 0 ? "+" : "−"}${Math.abs(o.impactCaps).toFixed(1)} pts.`,
      records: recordsLine(sc, o.topics),
      basis: o.basis,
      share: o.share,
      score: impact * o.share * (1 - cov),
      coverage: cov,
      topics: o.topics,
      signal: o.signal,
      addressedBy: [],
      wildcard: o.wildcard,
    });
  }
  // Decisions that are blocked by legal or organisational prerequisites, grouped by blocker.
  const blocked = new Map<string, { ids: string[]; cond?: Cond }>();
  for (const d of sc.decisions) {
    for (const b of blockers(sc, state, d)) {
      if (b.kind !== "requires") continue;
      const g = blocked.get(b.why) ?? { ids: [], cond: b.cond };
      g.ids.push(d.id);
      blocked.set(b.why, g);
    }
  }
  for (const [why, g] of blocked) {
    if (g.ids.length < 2) continue;
    const topics = g.cond?.topic ? [g.cond.topic] : [...new Set(g.ids.flatMap((id) => sc.decisions.find((d) => d.id === id)!.topics))];
    const cov = Math.min(...topics.map((t) => coverage(sc, t)));
    const unlock = g.cond ? unlockers(sc, g.cond).filter((id) => feasibility(sc, state, sc.decisions.find((d) => d.id === id)!).length === 0) : [];
    cands.push({
      id: `blocked:${why}`,
      type: "blocked",
      headline: `${g.ids.length} options are not possible yet — ${why.charAt(0).toLowerCase()}${why.slice(1)}`,
      why: `Blocked: ${g.ids.map((id) => sc.decisions.find((d) => d.id === id)!.title).join("; ")}.`,
      records: recordsLine(sc, topics),
      basis: "empirical",
      score: 0.08 * g.ids.length * (1 - cov),
      coverage: cov,
      topics,
      addressedBy: unlock,
    });
  }
  const feasibleNow = sc.decisions.filter((d) => feasibility(sc, state, d).length === 0);
  for (const c of cands) {
    if (c.type === "blocked") continue;
    c.addressedBy = feasibleNow.filter((d) => addresses(sc, state, d, c.id)).map((d) => d.id).slice(0, 3);
  }
  cands.sort((a, b) => b.score - a.score);
  const strong = cands.filter((c) => c.score >= MIN_SCORE);
  const findings: Finding[] = [];
  for (const c of strong) {
    if (findings.length >= MAX_INSIGHTS) break;
    // At most one wild card among the insights: rare events must not crowd out the likely ones.
    if (c.wildcard && findings.some((f) => f.wildcard)) continue;
    const dup = findings.some((f) => f.topics[0] && f.topics[0] === c.topics[0]);
    if (dup && strong.length - strong.indexOf(c) > MAX_INSIGHTS - findings.length) continue;
    findings.push(c);
  }

  // Two decisions that address the same finding and fit in one quarter: suggest them as a package.
  for (const f of findings) {
    if (f.type === "blocked" || f.addressedBy.length < 2) continue;
    const plan = packagePlan(sc, state, f.addressedBy.slice(0, 2));
    if (plan.ok.length === 2 && plan.excess === 0) f.package = plan.ok;
  }

  const options: OptionView[] = sc.decisions.map((d) => {
    const blockedBy = feasibility(sc, state, d);
    return { id: d.id, title: d.title, category: d.category, summary: d.summary, feasible: blockedBy.length === 0, blockedBy, suggested: false };
  });
  const relevance = (id: string) => {
    return cands.slice(0, 6).reduce((a, f) => a + (f.addressedBy.includes(id) ? f.score : 0), 0);
  };
  const ranked = options.filter((o) => o.feasible).sort((a, b) => relevance(b.id) - relevance(a.id));
  for (const o of ranked.slice(0, 3)) {
    if (relevance(o.id) <= 0) continue;
    o.suggested = true;
    const f = cands.slice(0, 6).find((x) => x.addressedBy.includes(o.id));
    o.reason = f ? (f.type === "blocked" ? `Unlocks: ${f.why.replace(/^Blocked: /, "").replace(/\.$/, "")}` : `Addresses: ${f.headline}`) : undefined;
  }

  // Nothing pressing: suggest what the last move made possible, favouring topics the records barely cover.
  if (parent && !options.some((o) => o.suggested)) {
    const novelty = (id: string) => {
      const ts = sc.decisions.find((d) => d.id === id)!.topics;
      return ts.reduce((a, t) => a + (1 - coverage(sc, t)), 0) / Math.max(1, ts.length);
    };
    const unlocked = options.filter((o) => o.feasible && feasibility(sc, parent, sc.decisions.find((d) => d.id === o.id)!).some((w) => !w.startsWith("Already decided")));
    for (const o of unlocked.sort((a, b) => novelty(b.id) - novelty(a.id)).slice(0, 3)) {
      const ts = sc.decisions.find((d) => d.id === o.id)!.topics.filter((t) => coverage(sc, t) <= NOT_IN_RECORDS + 1e-9).map((t) => sc.topics[t] ?? t);
      o.suggested = true;
      o.reason = `Now possible${ts.length ? `; your records say little about ${ts.slice(0, 2).join(" and ").toLowerCase()}` : ""}`;
    }
  }

  const ids = result.decisionIds ?? (sc.decisions.some((d) => d.id === result.decisionId) ? [result.decisionId] : []);
  const decTitle = ids.map((id) => sc.decisions.find((d) => d.id === id)?.title ?? id).join(" + ");
  const settled = result.occurrences.filter((o) => o.inSettled && o.kind !== "tension").slice(0, 2).map((o) => o.title);
  const headline = `${decTitle || "No new decision"}${settled.length ? ` → ${settled.join("; ")}` : " → no major reactions this quarter"}`;
  return { findings, options, headline };
}

/** Options at the very start (no step yet): feasibility only, suggestions from the open topics in the records. */
export function startOptions(sc: Scenario, state: WorldState): OptionView[] {
  return sc.decisions.map((d) => {
    const blockedBy = feasibility(sc, state, d);
    return { id: d.id, title: d.title, category: d.category, summary: d.summary, feasible: blockedBy.length === 0, blockedBy, suggested: false };
  });
}
