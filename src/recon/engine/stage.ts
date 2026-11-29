// Three-way view of a tree node for the cinematic UI: Decisions · Threats (+ world views) · Data.
// CONTRACT STUB written by the controller: correct shape, crude content. Task 1 replaces the body
// (keep the signature `stageView(sc, tree, nodeId): StageView`).
import { bindScenario, quarterLabel } from "./state";
import { optionsAt } from "./tree";
import type { Scenario, Tree } from "./types";
import type { StageView } from "./stageTypes";

export function stageView(sc: Scenario, tree: Tree, nodeId: string): StageView {
  bindScenario(sc);
  const node = tree.nodes[nodeId];
  const parent = node.parentId ? tree.nodes[node.parentId] : null;
  const title = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  const opts = optionsAt(sc, tree, nodeId);
  const feasible = opts.filter((o) => o.feasible).sort((a, b) => Number(b.suggested) - Number(a.suggested)).slice(0, 7);
  const ids = node.decisionIds ?? (node.decisionId ? [node.decisionId] : []);
  const prevOffered = parent ? optionsAt(sc, tree, parent.id).filter((o) => o.feasible && !ids.includes(o.id)) : [];
  const res = node.result;
  return {
    nodeId,
    quarterLabel: quarterLabel(sc, node.state.quarter),
    current: node.parentId ? { title: ids.length ? ids.map(title).join(" + ") : "Wait a quarter", decisionIds: ids } : null,
    question: sc.question,
    company: sc.company,
    previousOptions: prevOffered.slice(0, 4).map((o) => ({ id: o.id, title: o.title })),
    decisions: feasible.map((o, i) => ({ id: o.id, title: o.title, category: o.category, summary: o.summary, weight: Math.max(0.15, 1 - i * 0.14), realisation: 0.7, basis: "model", suggested: o.suggested, reason: o.reason, frictions: [] })),
    blocked: opts.filter((o) => !o.feasible).map((o) => ({ id: o.id, title: o.title, category: o.category, why: o.blockedBy })),
    threats: {
      items: (res?.occurrences ?? []).filter((o) => o.impactCash < 0 || o.impactCaps < 0 || o.kind === "tension").slice(0, 8).map((o) => ({ key: o.key, title: o.title, kind: o.wildcard ? "wildcard" : o.kind, frictions: [], share: o.share, basis: o.basis, severity: Math.min(1, o.share * 2), why: o.why, signal: o.signal, worldViewIds: [] })),
      worldViews: [],
    },
    analysis: {
      headline: res?.headline ?? sc.question,
      notPossibleYet: opts.filter((o) => !o.feasible).slice(0, 4).map((o) => ({ title: o.title, why: o.blockedBy.join("; ") })),
      keepInMind: (res?.findings ?? []).slice(0, 3).map((f) => ({ text: f.headline, tag: f.type === "risk" ? "RISK" : f.type === "gap" ? "WEAK SPOT" : f.type === "tension" ? "TENSION" : f.type === "opportunity" ? "OPPORTUNITY" : undefined, records: f.records })),
    },
    data: {
      assumptions: ids.flatMap((id) => (sc.decisions.find((d) => d.id === id)?.assumptions ?? []).map((a) => ({ ...a, decisionId: id }))),
      stakeholderEffects: [],
      reasoning: node.state.log.filter((l) => l.quarter === node.state.quarter).map((l) => l.text).slice(0, 8),
      numbers: sc.headline.map((v) => ({ label: sc.vars.find((x) => x.id === v)?.label ?? v, value: (node.state.v[v] ?? 0).toFixed(1), basis: "model" as const })),
      method: res ? `${res.runs} seeded runs; representative run shown.` : "Start state.",
      sources: sc.evidence,
    },
  };
}
