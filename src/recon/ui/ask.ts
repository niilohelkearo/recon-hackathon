// "Ask AI" (lightweight): answers are composed from the current simulation state. No live LLM, no API cost.
import { quarterLabel, type Scenario, type TreeNode } from "../engine";
import { coverage, NOT_IN_RECORDS } from "../engine/analyst";

export const PRESETS = ["What is the biggest risk?", "What might leadership be missing?", "What should we do next?", "Why did this happen?"];

/** Topics that matter at this node (from its findings, occurrences and suggested options). */
export function nodeTopics(sc: Scenario, node: TreeNode): Set<string> {
  const r = node.result;
  const ts = new Set<string>();
  r?.findings.forEach((f) => f.topics.forEach((t) => ts.add(t)));
  r?.occurrences.slice(0, 6).forEach((o) => o.topics.forEach((t) => ts.add(t)));
  r?.options.filter((o) => o.suggested).forEach((o) => sc.decisions.find((d) => d.id === o.id)?.topics.forEach((t) => ts.add(t)));
  return ts;
}

export function blindSpots(sc: Scenario, node: TreeNode) {
  const rel = nodeTopics(sc, node);
  const all = Object.keys(sc.topics);
  const group = (pred: (c: number) => boolean) => all.filter((t) => pred(coverage(sc, t))).map((t) => ({ id: t, label: sc.topics[t], relevant: rel.has(t) })).sort((a, b) => Number(b.relevant) - Number(a.relevant));
  return {
    considered: group((c) => c >= 0.8),
    mentioned: group((c) => c >= 0.45 && c < 0.8),
    assumed: group((c) => c < NOT_IN_RECORDS - 1e-9),
    underexplored: group((c) => Math.abs(c - NOT_IN_RECORDS) < 1e-9),
  };
}

export function answer(sc: Scenario, node: TreeNode, q: string): string {
  const t = q.toLowerCase();
  const r = node.result;
  const title = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  const threats = (r?.occurrences ?? []).filter((o) => o.impactCash < -0.05 || o.impactCaps < -0.5).sort((a, b) => b.share - a.share);
  if (/risk|threat|uhk|danger|worst/.test(t)) {
    const o = threats[0];
    if (!o) return "No threat shows up in at least 8 % of the simulated runs of this quarter.";
    return `${o.title} — in ${Math.round(o.share * 100)} % of simulated runs (${o.basis}). ${o.why}${o.signal ? ` Watch for: ${o.signal}.` : ""}`;
  }
  if (/miss|blind|sokea|unknown|underexplor|huomi|not see/.test(t)) {
    const b = blindSpots(sc, node);
    const u = b.underexplored.filter((x) => x.relevant).map((x) => x.label.toLowerCase());
    const a = b.assumed.filter((x) => x.relevant).map((x) => x.label.toLowerCase());
    const parts = [];
    if (u.length) parts.push(`This situation touches topics your records never discuss: ${u.join(", ")}.`);
    if (a.length) parts.push(`It also tests assumptions the records treat as safe: ${a.join(", ")}.`);
    const f = r?.findings[0];
    if (f) parts.push(`The analyst's top point: ${f.headline}.`);
    return parts.join(" ") || "Nothing here goes beyond what the leadership records already cover.";
  }
  if (/next|do |seuraav|should|recommend|suggest/.test(t)) {
    const s = r?.options.filter((o) => o.suggested) ?? [];
    if (!s.length) return "No option stands out in the model right now. Try continuing one quarter or exploring a different branch.";
    return `Options that help here: ${s.map((o) => `${o.title}${o.reason ? ` (${o.reason.charAt(0).toLowerCase()}${o.reason.slice(1)})` : ""}`).join("; ")}.`;
  }
  if (/why|miksi|happen|cause/.test(t)) {
    const log = node.state.log.filter((e) => e.quarter === node.state.quarter).map((e) => e.text);
    if (!log.length) return `${sc.question} This is the starting point: nothing has been decided yet.`;
    return `In ${quarterLabel(sc, node.state.quarter)}: ${log.join(" → ")}. Reactions come from each actor's own incentives (what they are rewarded on).`;
  }
  if (/compare|vertaa|differ/.test(t)) return "Click a bubble, choose Compare, then pick a second bubble: you see the two paths side by side.";
  const d = node.decisionId ? title(node.decisionId) : "the starting point";
  return `${r?.headline ?? d}. ${r?.findings[0] ? `Most important: ${r.findings[0].headline}.` : ""} Ask about risks, blind spots, next steps or why something happened.`;
}
