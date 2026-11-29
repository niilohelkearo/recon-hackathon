// AI Analyst (deterministic): decides which findings matter for THIS leadership team, using what its
// meeting records already cover. Relevance = impact × likelihood × (1 − coverage).
import { blockers, feasibility, unlockers } from "./step";
import type { Cond, Coverage, Finding, OptionView, Scenario, StepResult, WorldState } from "./types";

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

const fmtMoney = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)} M€`;

export function analyse(sc: Scenario, state: WorldState, result: Omit<StepResult, "findings" | "options" | "headline">): Pick<StepResult, "findings" | "options" | "headline"> {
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
      why: `${o.why} Compared with runs where it does not happen: ${cashVar?.label.toLowerCase() ?? "cash"} ${fmtMoney(o.impactCash)}, capabilities ${o.impactCaps >= 0 ? "+" : "−"}${Math.abs(o.impactCaps).toFixed(1)} pts.`,
      records: recordsLine(sc, o.topics),
      basis: o.basis,
      share: o.share,
      score: impact * o.share * (1 - cov),
      coverage: cov,
      topics: o.topics,
      signal: o.signal,
      addressedBy: [],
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
    const evidence = sc.evidence.find((e) => e.id === g.cond?.evidenceId);
    if (g.ids.length < 2 && evidence?.kind !== "public_fact") continue;
    const topics = g.cond?.topic ? [g.cond.topic] : [...new Set(g.ids.flatMap((id) => sc.decisions.find((d) => d.id === id)!.topics))];
    const cov = Math.min(...topics.map((t) => coverage(sc, t)));
    const unlock = g.cond ? unlockers(sc, g.cond).filter((id) => feasibility(sc, state, sc.decisions.find((d) => d.id === id)!).length === 0) : [];
    cands.push({
      id: `blocked:${why}`,
      type: "blocked",
      headline: `${g.ids.length} ${g.ids.length === 1 ? "option needs" : "options need"} a prerequisite — ${why.charAt(0).toLowerCase()}${why.slice(1)}`,
      why: `Blocked: ${g.ids.map((id) => sc.decisions.find((d) => d.id === id)!.title).join("; ")}.${evidence ? ` ${evidence.value}` : ""}`,
      records: recordsLine(sc, topics),
      basis: evidence?.kind === "public_fact" && evidence.source ? "empirical" : "assumption",
      score: 0.08 * g.ids.length * (1 - cov),
      coverage: cov,
      topics,
      addressedBy: unlock,
    });
  }
  for (const c of cands) {
    if (c.type === "blocked") continue;
    c.addressedBy = sc.decisions
      .filter((d) => !state.decided.includes(d.id) && d.topics.some((t) => c.topics.includes(t)) && feasibility(sc, state, d).length === 0)
      .map((d) => d.id)
      .slice(0, 3);
  }
  cands.sort((a, b) => b.score - a.score);
  const strong = cands.filter((c) => c.score >= MIN_SCORE);
  const findings: Finding[] = [];
  for (const c of strong) {
    if (findings.length >= MAX_INSIGHTS) break;
    const dup = findings.some((f) => f.topics[0] && f.topics[0] === c.topics[0]);
    if (dup && strong.length - strong.indexOf(c) > MAX_INSIGHTS - findings.length) continue;
    findings.push(c);
  }

  const options: OptionView[] = sc.decisions.map((d) => {
    const blockedBy = feasibility(sc, state, d);
    return { id: d.id, title: d.title, category: d.category, summary: d.summary, feasible: blockedBy.length === 0, blockedBy, suggested: false };
  });
  const relevance = (id: string) => {
    const d = sc.decisions.find((x) => x.id === id)!;
    return cands.slice(0, 6).reduce((a, f) => a + (f.addressedBy.includes(id) ? 2 * f.score : d.topics.some((t) => f.topics.includes(t)) ? f.score : 0), 0);
  };
  const ranked = options.filter((o) => o.feasible).sort((a, b) => relevance(b.id) - relevance(a.id));
  for (const o of ranked.slice(0, 3)) {
    if (relevance(o.id) <= 0) continue;
    o.suggested = true;
    const f = cands.slice(0, 6).find((x) => x.addressedBy.includes(o.id)) ?? cands.slice(0, 6).find((x) => sc.decisions.find((d) => d.id === o.id)!.topics.some((t) => x.topics.includes(t)));
    o.reason = f ? (f.type === "blocked" ? `Unlocks: ${f.why.replace(/^Blocked: /, "").replace(/\.$/, "")}` : `Addresses: ${f.headline}`) : undefined;
  }

  const dec = sc.decisions.find((d) => d.id === result.decisionId);
  const settled = result.occurrences.filter((o) => o.inSettled && o.kind !== "tension").slice(0, 2).map((o) => o.title);
  const headline = `${dec ? dec.title : "No new decision"}${settled.length ? ` → ${settled.join("; ")}` : " → no major reactions this quarter"}`;
  return { findings, options, headline };
}

/** Options at the very start (no step yet): feasibility only, suggestions from the open topics in the records. */
export function startOptions(sc: Scenario, state: WorldState): OptionView[] {
  return sc.decisions.map((d) => {
    const blockedBy = feasibility(sc, state, d);
    return { id: d.id, title: d.title, category: d.category, summary: d.summary, feasible: blockedBy.length === 0, blockedBy, suggested: false };
  });
}
