// Three-way view of a tree node for the cinematic UI (PROMPT_UI_CINEMATIC §3): Decisions · Threats (+ background
// world views) · Data. Deterministic: every sample uses seeded runs derived from the tree seed and node ids.
// Generic: no scenario names; everything concrete comes from the scenario data.
//
// Sampling (kept small for the < 150 ms budget, results memoised per node state):
//   • past runs    – the first PAST_RUNS runs of the quarter that led to this node, replayed with the same seeds
//                    `step` used (identical to the first runs of the node's own sample).
//   • preview runs – PREVIEW_RUNS seeded one-quarter runs per feasible option from this node (common random
//                    numbers across options, so options differ by the decision, not by luck).
import { addresses, coverage, NOT_IN_RECORDS, recordsLine } from "./analyst";
import { bindScenario, capsAverage, checkAll, quarterLabel, rngFor } from "./state";
import { blockers, packagePlan, runQuarter, unlockers } from "./step";
import { optionsAt } from "./tree";
import { previewDecision, type Preview } from "./preview";
import { linkWorldViews, raisesThreat, worldViewShares, type SampleRun, type ThreatRef } from "./worldviews";
import type { ActorDef, Basis, Category, DecisionDef, OptionView, Scenario, Tree, TreeNode, WorldState } from "./types";
import type { Friction, Stakeholder, StageDecision, StageInsight, StageThreat, StageView } from "./stageTypes";

export const PAST_RUNS = 32;
export const PREVIEW_RUNS = 10;
const MAX_DECISIONS = 7;
const MAX_THREATS = 8;
const MAX_BLINDSPOTS = 2;
const MAX_PREVIOUS = 4;
const WEIGHT_FLOOR = 0.15;

const FRICTION_ORDER: Friction[] = ["internal", "talent", "language", "legal", "stakeholder", "capacity", "market"];
const CATEGORY_FRICTIONS: Record<Category, Friction[]> = {
  physical: ["capacity"],
  people: ["talent", "internal"],
  language: ["language"],
  legal: ["legal"],
  governance: ["internal"],
  commercial: ["market"],
};
const sortFrictions = (xs: Iterable<Friction>): Friction[] => {
  const set = new Set(xs);
  return FRICTION_ORDER.filter((f) => set.has(f));
};
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const short = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

// ---------- helpers over scenario data ----------
const decisionOf = (sc: Scenario, id: string) => sc.decisions.find((d) => d.id === id);
const actorOf = (sc: Scenario, id?: string) => (id ? sc.actors.find((a) => a.id === id) : undefined);
const topicFrictions = (sc: Scenario, topics: string[]): Friction[] => topics.flatMap((t) => sc.topicFrictions?.[t] ?? []);

function stakeholderOf(a: ActorDef | undefined): Stakeholder | undefined {
  if (!a) return undefined;
  if (a.stakeholder) return a.stakeholder;
  return a.group === "internal" ? (a.influence >= 0.7 ? "leadership" : "employees") : "partners";
}

/** Friction tags of a decision: category, topics, the topics of its unmet requirements, load, actors it hits. */
function decisionFrictions(sc: Scenario, d: DecisionDef, preview: Preview): Friction[] {
  const out: Friction[] = [...CATEGORY_FRICTIONS[d.category], ...topicFrictions(sc, d.topics), ...(d.frictions ?? [])];
  for (const c of d.requires ?? []) if (c.topic) out.push(...topicFrictions(sc, [c.topic]));
  if ((d.load ?? 1) >= 2) out.push("capacity");
  for (const a of preview.affected) {
    if (a.delta >= 0) continue;
    const def = actorOf(sc, a.actorId);
    const st = stakeholderOf(def);
    out.push(def?.group === "internal" ? "internal" : st === "competitors" ? "market" : "stakeholder");
  }
  return sortFrictions(out);
}

interface KeyInfo extends ThreatRef {
  kind: "reaction" | "event" | "tension";
  title: string;
  stakeholder?: Stakeholder;
  frictions: Friction[];
  signal?: string;
  wildcard?: boolean;
  basis: Basis;
  why: string;
}

/** What an occurrence key stands for (scenario data only, no simulation). */
function keyInfo(sc: Scenario, key: string): KeyInfo | null {
  const kind = key.slice(0, key.indexOf(":"));
  const rest = key.slice(key.indexOf(":") + 1);
  if (kind === "reaction") {
    const [aid, rid] = rest.split(".");
    const a = actorOf(sc, aid);
    const r = a?.reactions.find((x) => x.id === rid);
    if (!a || !r) return null;
    const topics = [...(r.topics ?? []), ...(a.topics ?? [])];
    const st = stakeholderOf(a);
    const fr: Friction[] = [...(r.frictions ?? topicFrictions(sc, topics)), a.group === "internal" ? "internal" : st === "competitors" ? "market" : "stakeholder"];
    return { key, kind: "reaction", actorId: aid, topics, title: `${a.name}: ${r.label}`, stakeholder: st, frictions: sortFrictions(fr), signal: r.signal, basis: "model", why: `${a.name} is rewarded on ${lowerFirst(a.incentiveNote)}.` };
  }
  if (kind === "event") {
    const e = sc.events.find((x) => x.id === rest);
    if (!e) return null;
    const fr: Friction[] = [...(e.frictions ?? topicFrictions(sc, e.topics))];
    if (e.stakeholder === "authorities") fr.push("legal");
    if (!fr.length) fr.push("market");
    // Panel text carries no likelihoods (numbers live in the Data drawer and the numeric share/severity fields).
    const why = e.wildcard ? `Rare wild card, an assumption rather than data${e.why ? `: ${e.why}` : ""}.` : e.source ? `Base rate from ${e.source}.` : e.rate > 0 ? "Assumed base rate (judgement, not data)." : "Happens when more initiatives are started than the organisation can execute.";
    return { key, kind: "event", topics: e.topics, title: e.title, stakeholder: e.stakeholder, frictions: sortFrictions(fr), signal: e.signal, wildcard: e.wildcard, basis: e.wildcard ? "assumption" : e.basis, why };
  }
  if (kind === "tension") {
    const [a, b] = rest.split("|").map((id) => actorOf(sc, id));
    if (!a || !b) return null;
    const topics = [...new Set([...(a.topics ?? []), ...(b.topics ?? [])])];
    return { key, kind: "tension", actorId: b.id, topics, title: `Internal tension: ${a.name} ↔ ${b.name}`, stakeholder: stakeholderOf(b), frictions: sortFrictions(["internal", ...topicFrictions(sc, topics)]), basis: "model", why: `Their incentives pull apart: ${a.name} — ${lowerFirst(a.incentiveNote)}; ${b.name} — ${lowerFirst(b.incentiveNote)}.` };
  }
  return null;
}

/** Severity 0..1 from impact and likelihood (soft saturation; tensions carry a fixed organisational cost). */
function severityOf(sc: Scenario, impactCash: number, impactCaps: number, share: number, tension: boolean): number {
  const cashScale = sc.vars.find((v) => v.id === sc.medoidVars[0])?.scale ?? 1;
  const impact = Math.max(0, -impactCash) / cashScale + Math.max(0, -impactCaps) / 5 + (tension ? 0.3 : 0);
  return clamp01(1 - Math.exp(-(impact * Math.sqrt(clamp01(share))) / 0.1));
}

// ---------- sampling ----------
interface Group {
  decisionId: string;
  runs: SampleRun[];
}

function pastRuns(sc: Scenario, tree: Tree, node: TreeNode, parent: TreeNode | null): SampleRun[] {
  if (!parent) return [];
  const ids = node.decisionIds ?? (node.decisionId ? [node.decisionId] : []);
  const plan = ids.length > 1 ? packagePlan(sc, parent.state, ids) : { ok: ids, excess: 0 };
  const decs = plan.ok.map((id) => decisionOf(sc, id)!).filter(Boolean);
  const out: SampleRun[] = [];
  for (let i = 0; i < PAST_RUNS; i++) out.push(runQuarter(sc, parent.state, decs, rngFor(tree.seed, parent.id, i), undefined, plan.excess));
  return out;
}

function previewRuns(sc: Scenario, tree: Tree, node: TreeNode, feasible: DecisionDef[]): Group[] {
  return feasible.map((d) => {
    const runs: SampleRun[] = [];
    for (let i = 0; i < PREVIEW_RUNS; i++) runs.push(runQuarter(sc, node.state, d, rngFor(tree.seed, "stage", node.id, i)));
    return { decisionId: d.id, runs };
  });
}

/**
 * Realisation (basis "model"): the chance a decision lands as intended. Per preview run, every friction that
 * hits the decision lowers the chance of landing multiplicatively:
 *   resistance by an internal actor the decision hurts      × (1 − 0.45)
 *   resistance by an external actor the decision hurts      × (1 − 0.30)
 *   an internal tension involving an actor it hurts          × (1 − 0.25)
 *   an event whose friction tags overlap the decision's      × (1 − 0.35)  (wild cards × (1 − 0.5))
 * realisation = mean over runs × structural factor, where the structural factor is
 *   1 − 0.05 × (load − 1) − 0.04 × (delayed effects ? 1 : 0) − 0.03 × max(0, friction tags − 2).
 */
function realisationOf(sc: Scenario, d: DecisionDef, runs: SampleRun[], preview: Preview, frictions: Friction[]): number {
  const hurt = new Set(preview.affected.filter((a) => a.delta < 0).map((a) => a.actorId));
  const fset = new Set(frictions);
  const landed = runs.map((r) => {
    let p = 1;
    for (const key of r.keys) {
      const kind = key.slice(0, key.indexOf(":"));
      const rest = key.slice(key.indexOf(":") + 1);
      if (kind === "reaction") {
        const aid = rest.split(".")[0];
        if (!hurt.has(aid)) continue;
        p *= actorOf(sc, aid)?.group === "internal" ? 0.55 : 0.7;
      } else if (kind === "tension") {
        if (rest.split("|").some((id) => hurt.has(id))) p *= 0.75;
      } else if (kind === "event") {
        const info = keyInfo(sc, key);
        if (!info || !info.frictions.some((f) => fset.has(f))) continue;
        p *= info.wildcard ? 0.5 : 0.65;
      }
    }
    return p;
  });
  const mean = landed.length ? landed.reduce((a, x) => a + x, 0) / landed.length : 0.8;
  const delayed = d.effects.some((e) => (e.delay ?? 0) > 0);
  const structural = 1 - 0.05 * Math.max(0, (d.load ?? 1) - 1) - (delayed ? 0.04 : 0) - 0.03 * Math.max(0, frictions.length - 2);
  return round3(Math.max(0.05, Math.min(0.98, mean * structural)));
}

/** Occurrences seen in the option previews: share over all preview runs, impact compared within each option. */
function previewOccurrences(sc: Scenario, groups: Group[]): { key: string; share: number; impactCash: number; impactCaps: number }[] {
  const total = groups.reduce((a, g) => a + g.runs.length, 0);
  if (!total) return [];
  const cash = (r: SampleRun) => r.state.v[sc.medoidVars[0]] ?? 0;
  const caps = (r: SampleRun) => capsAverage(sc, r.state);
  const keys = new Set(groups.flatMap((g) => g.runs.flatMap((r) => [...r.keys])));
  const out: { key: string; share: number; impactCash: number; impactCaps: number }[] = [];
  for (const key of keys) {
    let n = 0;
    let wc = 0;
    let wk = 0;
    let wn = 0;
    for (const g of groups) {
      const w = g.runs.filter((r) => r.keys.has(key));
      const wo = g.runs.filter((r) => !r.keys.has(key));
      n += w.length;
      if (!w.length || !wo.length) continue;
      const m = (xs: SampleRun[], f: (r: SampleRun) => number) => xs.reduce((a, r) => a + f(r), 0) / xs.length;
      wc += w.length * (m(w, cash) - m(wo, cash));
      wk += w.length * (m(w, caps) - m(wo, caps));
      wn += w.length;
    }
    out.push({ key, share: n / total, impactCash: wn ? wc / wn : 0, impactCaps: wn ? wk / wn : 0 });
  }
  return out;
}

// ---------- decisions ----------
interface Ranked {
  option: OptionView;
  def: DecisionDef;
  score: number;
  realisation: number;
  frictions: Friction[];
  preview: Preview;
}

interface Core {
  ranked: Ranked[];
  groups: Group[];
}

const coreMemo = new WeakMap<Scenario, Map<string, WeakMap<WorldState, Core>>>();
const viewMemo = new WeakMap<Scenario, Map<string, WeakMap<WorldState, StageView>>>();
function memoFor<T>(m: WeakMap<Scenario, Map<string, WeakMap<WorldState, T>>>, sc: Scenario, seed: string): WeakMap<WorldState, T> {
  let bySeed = m.get(sc);
  if (!bySeed) m.set(sc, (bySeed = new Map()));
  let w = bySeed.get(seed);
  if (!w) bySeed.set(seed, (w = new WeakMap()));
  return w;
}

/**
 * Rank every feasible option of a node (best first). Score = Analyst suggestion + how much of the node's
 * threats it addresses + how much it unlocks + how little the records cover its topics + 0.35 × realisation.
 */
function rankCore(sc: Scenario, tree: Tree, nodeId: string): Core {
  const node = tree.nodes[nodeId];
  const memo = memoFor(coreMemo, sc, tree.seed);
  const hit = memo.get(node.state);
  if (hit) return hit;
  const opts = optionsAt(sc, tree, nodeId);
  const feasibleOpts = opts.filter((o) => o.feasible);
  const defs = feasibleOpts.map((o) => decisionOf(sc, o.id)!);
  const groups = previewRuns(sc, tree, node, defs);
  const suggested = feasibleOpts.filter((o) => o.suggested).map((o) => o.id);
  // Threat keys of the quarter that led here, weighted by severity, for the "addresses" term.
  const occ = (node.result?.occurrences ?? []).filter((o) => o.impactCash < 0 || o.impactCaps < 0 || o.kind === "tension");
  const top = occ.map((o) => ({ key: o.key, sev: severityOf(sc, o.impactCash, o.impactCaps, o.share, o.kind === "tension") })).sort((a, b) => b.sev - a.sev).slice(0, 4);
  // Blocked options and what would unlock them.
  const blockedConds = sc.decisions.flatMap((d) => blockers(sc, node.state, d).filter((b) => b.kind === "requires" && b.cond).map((b) => b.cond!));
  const ranked: Ranked[] = feasibleOpts.map((o, i) => {
    const def = defs[i];
    const preview = previewDecision(sc, node.state, def.id);
    const frictions = decisionFrictions(sc, def, preview);
    const realisation = realisationOf(sc, def, groups[i].runs, preview, frictions);
    const sIdx = suggested.indexOf(o.id);
    const analyst = sIdx >= 0 ? 0.5 - 0.05 * sIdx : 0;
    const addr = top.reduce((a, t) => a + (addresses(sc, node.state, def, t.key) ? 0.3 * t.sev : 0), 0);
    const unlock = Math.min(0.3, 0.06 * blockedConds.filter((c) => unlockers(sc, c).includes(def.id)).length);
    const novelty = def.topics.length ? (0.2 * def.topics.reduce((a, t) => a + (1 - coverage(sc, t)), 0)) / def.topics.length : 0;
    return { option: o, def, preview, frictions, realisation, score: analyst + addr + unlock + novelty + 0.35 * realisation };
  });
  // Diversity: greedy pick with a penalty for repeating a category, so HR, language, legal and partnership
  // decisions stay first-class next to physical moves.
  const pool = [...ranked].sort((a, b) => b.score - a.score || a.def.id.localeCompare(b.def.id));
  const picked: Ranked[] = [];
  const count: Partial<Record<Category, number>> = {};
  while (pool.length) {
    let bi = 0;
    let bs = -Infinity;
    pool.forEach((r, i) => {
      const s = r.score - 0.15 * (count[r.def.category] ?? 0);
      if (s > bs) [bs, bi] = [s, i];
    });
    const [r] = pool.splice(bi, 1);
    count[r.def.category] = (count[r.def.category] ?? 0) + 1;
    picked.push({ ...r, score: Math.max(0, bs) });
  }
  // At least two non-physical options in the top 7 when feasible.
  const top7 = picked.slice(0, MAX_DECISIONS);
  const nonPhys = top7.filter((r) => r.def.category !== "physical").length;
  if (nonPhys < 2) {
    const extra = picked.slice(MAX_DECISIONS).filter((r) => r.def.category !== "physical").slice(0, 2 - nonPhys);
    for (const e of extra) {
      const j = picked.map((r) => r.def.category).lastIndexOf("physical", MAX_DECISIONS - 1);
      if (j < 0) break;
      const k = picked.indexOf(e);
      e.score = picked[j].score;
      [picked[j], picked[k]] = [e, picked[j]];
    }
  }
  // Headline moves (scenario flag, e.g. the first store openings) are always in the top 7 when feasible: each
  // one outside takes the slot of the lowest-ranked option that is neither a headline move nor needed for the
  // two-non-physical rule.
  for (const hm of picked.slice(MAX_DECISIONS).filter((r) => r.def.headlineMove)) {
    const k = picked.indexOf(hm);
    const top = picked.slice(0, MAX_DECISIONS);
    const spareNonPhys = top.filter((r) => r.def.category !== "physical").length - (hm.def.category !== "physical" ? 0 : 2) > 0;
    let j = -1;
    for (let i = MAX_DECISIONS - 1; i >= 0; i--) {
      const r = picked[i];
      if (r.def.headlineMove) continue;
      if (r.def.category !== "physical" && !spareNonPhys) continue;
      j = i;
      break;
    }
    if (j < 0) continue;
    hm.score = Math.max(hm.score, picked[j].score);
    [picked[j], picked[k]] = [hm, picked[j]];
  }
  picked.splice(0, MAX_DECISIONS, ...picked.slice(0, MAX_DECISIONS).sort((a, b) => b.score - a.score));
  // Scores must not increase down the list (weights are monotone, best first).
  for (let i = 1; i < picked.length; i++) picked[i].score = Math.min(picked[i].score, picked[i - 1].score);
  const core = { ranked: picked, groups };
  memo.set(node.state, core);
  return core;
}

// ---------- the view ----------
export function stageView(sc: Scenario, tree: Tree, nodeId: string): StageView {
  bindScenario(sc);
  const node = tree.nodes[nodeId];
  const memo = memoFor(viewMemo, sc, tree.seed);
  const cached = memo.get(node.state);
  if (cached && cached.nodeId === nodeId) return cached;
  const view = build(sc, tree, node);
  memo.set(node.state, view);
  return view;
}

function build(sc: Scenario, tree: Tree, node: TreeNode): StageView {
  const parent = node.parentId ? tree.nodes[node.parentId] : null;
  const title = (id: string) => decisionOf(sc, id)?.title ?? id;
  const ids = node.decisionIds ?? (node.decisionId ? [node.decisionId] : []);
  const res = node.result;
  const opts = optionsAt(sc, tree, node.id);
  const { ranked, groups } = rankCore(sc, tree, node.id);
  const past = pastRuns(sc, tree, node, parent);

  // 1. Decisions
  const shown = ranked.slice(0, MAX_DECISIONS);
  const topScore = Math.max(1e-6, shown[0]?.score ?? 1);
  const decisions: StageDecision[] = shown.map((r) => ({
    id: r.def.id,
    title: r.def.title,
    category: r.def.category,
    summary: r.def.summary,
    weight: round3(Math.max(WEIGHT_FLOOR, Math.min(1, r.score / topScore))),
    realisation: r.realisation,
    basis: "model",
    suggested: r.option.suggested,
    reason: r.option.reason,
    frictions: r.frictions,
  }));

  // Blocked options (not "already decided": those are history, not "not possible yet").
  const blockedOpts = opts.filter((o) => !o.feasible && o.blockedBy.some((w) => !w.startsWith("Already decided")));
  const blocked = blockedOpts.map((o) => ({ id: o.id, title: o.title, category: o.category, why: o.blockedBy.filter((w) => !w.startsWith("Already decided")) }));

  // 2. Threats: what happened this quarter, what the option previews show next, and leadership blind spots.
  const cands: (StageThreat & { topics: string[]; actorId?: string })[] = [];
  const seen = new Set<string>();
  const addOcc = (o: { key: string; share: number; impactCash: number; impactCaps: number }, ahead: boolean) => {
    if (seen.has(o.key)) return;
    const info = keyInfo(sc, o.key);
    if (!info) return;
    const neg = o.impactCash < -0.02 || o.impactCaps < -0.3;
    if (!neg && info.kind !== "tension" && !(info.wildcard && ahead === false)) return;
    if (!info.wildcard && o.share < 0.02) return;
    let severity = severityOf(sc, o.impactCash, o.impactCaps, o.share, info.kind === "tension");
    if (ahead) severity *= 0.8;
    seen.add(o.key);
    const why = info.why;
    cands.push({
      key: o.key,
      title: info.title,
      kind: info.wildcard ? "wildcard" : info.kind,
      stakeholder: info.stakeholder,
      frictions: info.frictions,
      share: round3(o.share),
      basis: info.basis,
      severity: round3(Math.max(0.05, severity)),
      why: ahead ? `Possible next quarter in the option previews. ${why}` : why,
      signal: info.signal,
      worldViewIds: [],
      topics: info.topics,
      actorId: info.actorId,
    });
  };
  for (const o of res?.occurrences ?? []) addOcc(o, false);
  for (const o of previewOccurrences(sc, groups)) addOcc(o, true);
  // Blind spots: topics this step touches that the records assume are fine or do not cover.
  const touched = new Map<string, number>();
  const touch = (t: string, w: number) => touched.set(t, (touched.get(t) ?? 0) + w);
  for (const id of node.state.decided) for (const t of decisionOf(sc, id)?.topics ?? []) touch(t, 1);
  for (const c of cands) for (const t of c.topics) touch(t, c.severity);
  for (const r of shown.slice(0, 3)) for (const t of r.def.topics) touch(t, 0.5);
  // World views that look likely make their topics part of this step too.
  const shares = worldViewShares(sc, [...past, ...groups.flatMap((g) => g.runs)], node.state);
  for (const { def, share } of shares) for (const r of def.raises) if (r.startsWith("topic:")) touch(r.slice(6), share);
  // Score: how little the records cover it (assumed fine counts most) and how much this step touches it.
  const blind = [...touched.entries()]
    .map(([t, w]) => ({ t, w, cov: coverage(sc, t) }))
    .filter((x) => x.cov <= NOT_IN_RECORDS + 1e-9)
    .map((x) => ({ ...x, score: 0.6 * (1 - x.cov) + 0.2 * Math.min(2, x.w) }))
    .sort((a, b) => b.score - a.score || a.t.localeCompare(b.t))
    .slice(0, MAX_BLINDSPOTS);
  const blindThreats = blind.map(({ t, w, cov }) => ({
    key: `blindspot:${t}`,
    title: `Blind spot: ${sc.topics[t] ?? t}`,
    kind: "blindspot" as const,
    stakeholder: "leadership" as Stakeholder,
    frictions: sortFrictions(topicFrictions(sc, [t]).length ? topicFrictions(sc, [t]) : ["internal"]),
    basis: "empirical" as Basis,
    severity: round3(clamp01(0.3 + 0.25 * (1 - cov) + 0.1 * Math.min(2, w))),
    why: `The leadership records: ${recordsLine(sc, [t])}.`,
    worldViewIds: [] as string[],
    topics: [t],
  }));
  cands.sort((a, b) => b.severity - a.severity || a.key.localeCompare(b.key));
  // A world view that raises none of the threats above contributes the event it warns about most (prospective:
  // no share, basis of the event), so every background view is concrete inside the Threats panel.
  const viewThreats: typeof cands = [];
  for (const { def, share } of shares) {
    const prelim = [...cands.slice(0, MAX_THREATS - blindThreats.length - viewThreats.length - 1), ...blindThreats, ...viewThreats];
    if (share < 0.05 || prelim.some((t) => raisesThreat(def, t))) continue;
    const evs = def.raises.filter((k) => k.startsWith("event:")).map((k) => sc.events.find((e) => `event:${e.id}` === k)).filter((e): e is NonNullable<typeof e> => Boolean(e))
      // Ruled out for good on this path (a "lacks" precondition whose flag is already set).
      .filter((e) => !(e.when ?? []).some((c) => "lacks" in c && node.state.flags.includes(c.lacks)));
    const ev = [...evs].sort((a, b) => Number(checkAll(node.state, b.when)) - Number(checkAll(node.state, a.when)) || Number(Boolean(a.wildcard)) - Number(Boolean(b.wildcard)) || b.rate - a.rate)[0];
    const info = ev ? keyInfo(sc, `event:${ev.id}`) : null;
    if (!ev || !info) continue;
    const dup = cands.findIndex((c) => c.key === info.key);
    if (dup >= 0) cands.splice(dup, 1);
    const now = checkAll(node.state, ev.when);
    viewThreats.push({
      key: info.key, title: info.title, kind: info.wildcard ? "wildcard" : "event", stakeholder: info.stakeholder, frictions: info.frictions, basis: info.basis,
      severity: round3(clamp01(0.25 + 0.5 * share)),
      why: `${def.title}. ${now ? "" : "Not possible yet on this path; becomes likely once its preconditions hold. "}${info.why}`,
      signal: info.signal ?? def.signal, worldViewIds: [], topics: info.topics,
    });
  }
  const occThreats = cands.slice(0, MAX_THREATS - blindThreats.length - viewThreats.length);
  const threatList: (StageThreat & { topics: string[] })[] = [...occThreats, ...blindThreats, ...viewThreats].sort((a, b) => b.severity - a.severity || a.key.localeCompare(b.key));

  // 3. World views over the past + preview runs, linked to the threats.
  const poolSize = past.length + groups.reduce((a, g) => a + g.runs.length, 0);
  const { views, byThreat } = linkWorldViews(shares, threatList);
  const items: StageThreat[] = threatList.map((t) => ({
    key: t.key, title: t.title, kind: t.kind, stakeholder: t.stakeholder, frictions: t.frictions, share: t.share, basis: t.basis,
    severity: t.severity, why: t.why, signal: t.signal, worldViewIds: byThreat[t.key] ?? [],
  }));

  // 4. Analysis
  const groupsBlocked = new Map<string, string[]>();
  for (const o of blockedOpts) {
    const d = decisionOf(sc, o.id)!;
    const b = blockers(sc, node.state, d).find((x) => x.kind !== "decided");
    if (!b) continue;
    groupsBlocked.set(b.why, [...(groupsBlocked.get(b.why) ?? []), o.title]);
  }
  const notPossibleYet = [...groupsBlocked.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 4).map(([why, titles]) => ({ title: titles.join(" · "), why }));

  const keepInMind = insights(sc, node, items, blindThreats, ranked, parent);
  const topThreat = items.find((t) => t.kind !== "blindspot");
  const headline = !parent
    ? `${ranked.length ? `${ranked.length} options are open` : "No option is open"}${blockedOpts.length ? `; ${blockedOpts.length} wait on prerequisites` : ""}.`
    : topThreat ? `Main threat after this move: ${short(topThreat.title, 90)}.` : "No major threat after this move.";

  // 5. Data
  const assumptions: StageView["data"]["assumptions"] = [];
  for (const id of ids) for (const a of decisionOf(sc, id)?.assumptions ?? []) assumptions.push({ text: a.text, basis: a.basis, decisionId: id });
  for (const r of shown) {
    for (const a of r.def.assumptions ?? []) if (!assumptions.some((x) => x.text === a.text)) assumptions.push({ text: a.text, basis: a.basis, decisionId: r.def.id });
    if (!r.def.assumptions?.length && r.def.consequences?.[0]) assumptions.push({ text: `${r.def.title}: ${lowerFirst(r.def.consequences[0])}`, basis: "model", decisionId: r.def.id });
  }

  const q = node.state.quarter;
  const log = node.state.log.filter((l) => l.quarter === q && parent);
  const occBy = new Map((res?.occurrences ?? []).map((o) => [o.key, o]));
  const stakeholderEffects: StageView["data"]["stakeholderEffects"] = [];
  for (const l of log) {
    if (l.kind === "reaction" && l.actorId) {
      const a = actorOf(sc, l.actorId);
      const o = occBy.get(`reaction:${l.actorId}.${l.refId}`);
      const dir = o ? (o.impactCash + o.impactCaps / 10 > 0.01 ? 1 : o.impactCash + o.impactCaps / 10 < -0.01 ? -1 : 0) : a?.group === "external" ? -1 : 0;
      stakeholderEffects.push({ who: a?.name ?? l.actorId, stakeholder: stakeholderOf(a) ?? "partners", effect: a?.reactions.find((r) => r.id === l.refId)?.label ?? l.text, direction: dir as -1 | 0 | 1 });
    }
  }
  for (const t of node.state.tensions.filter((x) => x.updated === q && parent)) {
    const a = actorOf(sc, t.a);
    const b = actorOf(sc, t.b);
    stakeholderEffects.push({ who: `${a?.name ?? t.a} ↔ ${b?.name ?? t.b}`, stakeholder: stakeholderOf(b) ?? "leadership", effect: `Tension over ${lowerFirst(t.cause)}`, direction: -1 });
  }
  for (const r of shown.slice(0, 3)) {
    for (const a of r.preview.affected.slice(0, 2)) {
      const def = actorOf(sc, a.actorId);
      stakeholderEffects.push({ who: a.name, stakeholder: stakeholderOf(def) ?? "partners", effect: `If “${short(r.def.title, 50)}”: ${a.delta >= 0 ? "gains" : "loses"} on ${a.via.join(" and ") || "its incentives"}`, direction: a.delta > 0 ? 1 : a.delta < 0 ? -1 : 0 });
    }
  }

  const order = ["decision", "landed", "reaction", "event", "tension", "blocked"] as const;
  const reasoning = parent
    ? [...log].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map((l) => {
        if (l.kind === "decision") return `Decision: ${l.text}`;
        if (l.kind === "landed") return `Landed: ${l.text}`;
        if (l.kind === "reaction") return `Reaction — ${l.text}`;
        if (l.kind === "event") return `Event: ${l.text}`;
        if (l.kind === "tension") return l.text;
        return l.text;
      }).slice(0, 12)
    : [`Start state ${quarterLabel(sc, 0)}: nothing decided yet.`, `${ranked.length} options are open, ${blockedOpts.length} wait on prerequisites.`];
  if (parent && !reasoning.length) reasoning.push(`Decision: ${ids.length ? ids.map(title).join(" + ") : "Wait a quarter"}`);
  if (parent && topThreat) reasoning.push(`Main threat now: ${topThreat.title}`);

  const fmt = (id: string, x: number) => {
    const v = sc.vars.find((d) => d.id === id);
    return `${x.toFixed(v?.digits ?? 1)}${v?.unit ? ` ${v.unit}` : ""}`;
  };
  const numbers = sc.headline.map((id) => {
    const sp = res?.spread?.[id];
    return { label: sc.vars.find((x) => x.id === id)?.label ?? id, value: fmt(id, node.state.v[id] ?? 0), p10: sp ? fmt(id, sp.p10) : undefined, p90: sp ? fmt(id, sp.p90) : undefined, basis: "model" as Basis };
  });
  const method = `${res?.runs ? `${res.runs} seeded runs of the quarter, representative run shown; ` : "Start state; "}realisation from ${PREVIEW_RUNS} seeded one-quarter previews per option; world-view shares over ${poolSize} simulated runs.`;

  return {
    nodeId: node.id,
    quarterLabel: quarterLabel(sc, node.state.quarter),
    current: parent ? { title: ids.length ? ids.map(title).join(" + ") : "Wait a quarter", decisionIds: ids } : null,
    question: sc.question,
    company: sc.company,
    previousOptions: parent ? rankCore(sc, tree, parent.id).ranked.filter((r) => !ids.includes(r.def.id)).slice(0, MAX_PREVIOUS).map((r) => ({ id: r.def.id, title: r.def.title })) : [],
    decisions,
    blocked,
    threats: { items, worldViews: views },
    analysis: { headline, notPossibleYet, keepInMind },
    data: { assumptions: assumptions.slice(0, 12), stakeholderEffects: stakeholderEffects.slice(0, 10), reasoning, numbers, method, sources: sc.evidence },
  };
}

/** At most 3 insights, always non-empty: the Analyst's findings first, then risk/tension, weak spot, opportunity. */
function insights(sc: Scenario, node: TreeNode, items: StageThreat[], blind: { key: string; title: string; topics: string[] }[], ranked: Ranked[], parent: TreeNode | null): StageInsight[] {
  const out: StageInsight[] = [];
  const add = (x: StageInsight) => {
    if (out.length < 3 && !out.some((y) => y.text === x.text)) out.push(x);
  };
  const tagOf = (t: string): StageInsight["tag"] => (t === "risk" ? "RISK" : t === "gap" || t === "blocked" ? "WEAK SPOT" : t === "tension" ? "TENSION" : t === "opportunity" ? "OPPORTUNITY" : undefined);
  for (const f of (node.result?.findings ?? []).slice(0, 2)) add({ text: f.headline, tag: tagOf(f.type), records: f.records });
  const risk = items.find((t) => t.kind !== "blindspot");
  if (risk) add({ text: risk.title, tag: risk.kind === "tension" ? "TENSION" : "RISK", records: recordsLine(sc, keyInfo(sc, risk.key)?.topics ?? []) || undefined });
  if (blind[0]) add({ text: blind[0].title.replace(/^Blind spot: /, "Your records barely cover: "), tag: "WEAK SPOT", records: recordsLine(sc, blind[0].topics) });
  const opp = ranked.find((r) => r.option.suggested) ?? ranked.find((r) => parent && blockers(sc, parent.state, r.def).some((b) => b.kind !== "decided")) ?? ranked[0];
  if (opp) {
    const why = opp.option.reason ?? (parent && blockers(sc, parent.state, opp.def).some((b) => b.kind !== "decided") ? "Now possible" : "Lands well in the previews");
    add({ text: `${opp.def.title}: ${lowerFirst(why)}`, tag: "OPPORTUNITY", records: recordsLine(sc, opp.def.topics) });
  }
  return out;
}
