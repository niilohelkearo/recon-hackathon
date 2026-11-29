// Decision tree: immutable nodes = states after a decision. Change an earlier decision (with replay of the
// later ones), stress-test a risk, compare two paths. No forced choice between futures.
import { analyse, startOptions } from "./analyst";
import { bindScenario, capsAverage, initialState, quarterLabel } from "./state";
import { feasibility, packagePlan, step, toIds } from "./step";
import type { Scenario, Tree, TreeNode } from "./types";

export function newTree(sc: Scenario, seed = "recon"): Tree {
  bindScenario(sc);
  const state = initialState(sc);
  const base = { decisionId: "start", decisionIds: [], runs: 0, settledRun: 0, occurrences: [], spread: {} };
  const result = { ...base, ...analyse(sc, state, base), headline: sc.question };
  const root: TreeNode = { id: "n0", parentId: null, decisionId: null, kind: "root", label: `Start · ${quarterLabel(sc, 0)}`, state, result, children: [], notes: [] };
  return { scenarioId: sc.id, seed, rootId: root.id, nodes: { [root.id]: root }, counter: 1 };
}

export function pathTo(tree: Tree, nodeId: string): TreeNode[] {
  const out: TreeNode[] = [];
  for (let n: TreeNode | undefined = tree.nodes[nodeId]; n; n = n.parentId ? tree.nodes[n.parentId] : undefined) out.unshift(n);
  return out;
}

function addNode(tree: Tree, n: Omit<TreeNode, "id" | "children">): { tree: Tree; id: string } {
  const id = `n${tree.counter}`;
  const node: TreeNode = { ...n, id, children: [] };
  const parent = tree.nodes[n.parentId!];
  return { id, tree: { ...tree, counter: tree.counter + 1, nodes: { ...tree.nodes, [id]: node, [parent.id]: { ...parent, children: [...parent.children, id] } } } };
}

/**
 * Take a decision, a package of decisions (applied in order within one quarter) or `null` = continue one quarter
 * from a node. Infeasible decisions inside a package are skipped with a note; a single infeasible decision throws.
 */
export function decide(sc: Scenario, tree: Tree, fromId: string, decisionId: string | string[] | null, opts: { force?: string; label?: string; runs?: number } = {}): { tree: Tree; id: string } {
  bindScenario(sc);
  const from = tree.nodes[fromId];
  const ids = toIds(decisionId);
  const notes: string[] = [];
  let take = ids;
  if (ids.length === 1) {
    const d = sc.decisions.find((x) => x.id === ids[0]);
    const why = d ? feasibility(sc, from.state, d) : ["Unknown decision"];
    if (why.length) throw new Error(`Not feasible: ${why.join("; ")}`);
  } else if (ids.length > 1) {
    const plan = packagePlan(sc, from.state, ids);
    if (!plan.ok.length) throw new Error(`Not feasible: ${plan.skipped.map((x) => x.why).join("; ")}`);
    const t = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
    if (plan.skipped.length) notes.push(`Not possible in this package, skipped: ${plan.skipped.map((x) => `${t(x.id)} (${x.why})`).join("; ")}`);
    if (plan.excess > 0) notes.push(`More initiatives than the organisation can execute this quarter (load ${plan.load} vs capacity ${plan.capacity.toFixed(1)}): execution capacity is used up.`);
    take = plan.ok;
  }
  const out = step(sc, from.state, take, tree.seed, fromId, { force: opts.force, runs: opts.runs });
  const result = { ...out.result, ...analyse(sc, out.state, out.result, from.state) };
  const titles = take.map((id) => sc.decisions.find((x) => x.id === id)!.title);
  const label = opts.label ?? `${quarterLabel(sc, out.state.quarter)} · ${titles.length ? titles.join(" + ") : "Continue without a new decision"}`;
  return addNode(tree, { parentId: fromId, decisionId: take[0] ?? null, decisionIds: take, kind: opts.force ? "stress" : take.length ? "decision" : "continue", label, state: out.state, result, notes });
}

/** The decisions a node took (a package or a single one). */
export const idsOf = (n: TreeNode): string[] => n.decisionIds ?? (n.decisionId ? [n.decisionId] : []);

/**
 * Change an earlier decision: a sibling of `nodeId` with `decisionId`, then (if `replay`) the later decisions
 * of the path from `nodeId` to `leafId` are re-applied in order. Infeasible ones are skipped with a note.
 */
export function changeDecision(sc: Scenario, tree: Tree, nodeId: string, decisionId: string | string[] | null, leafId: string, replay = true): { tree: Tree; id: string; skipped: string[] } {
  const node = tree.nodes[nodeId];
  if (!node.parentId) throw new Error("The start cannot be changed");
  let { tree: t, id } = decide(sc, tree, node.parentId, decisionId);
  const skipped: string[] = [];
  if (replay) {
    const path = pathTo(tree, leafId);
    const i = path.findIndex((n) => n.id === nodeId);
    for (const later of i >= 0 ? path.slice(i + 1) : []) {
      if (later.kind === "stress") continue;
      const ids = idsOf(later);
      const plan = packagePlan(sc, t.nodes[id].state, ids);
      for (const x of plan.skipped) skipped.push(sc.decisions.find((d) => d.id === x.id)?.title ?? x.id);
      if (ids.length && !plan.ok.length) continue;
      ({ tree: t, id } = decide(sc, t, id, plan.ok.length > 1 ? plan.ok : plan.ok[0] ?? null));
    }
    if (skipped.length) t = { ...t, nodes: { ...t.nodes, [id]: { ...t.nodes[id], notes: [...t.nodes[id].notes, `Not possible on this path, skipped: ${skipped.join("; ")}`] } } };
  }
  return { tree: t, id, skipped };
}

/** Stress test: same decision from the same state, but settle on a run where the given occurrence happens. */
export function stressTest(sc: Scenario, tree: Tree, nodeId: string, occurrenceKey: string): { tree: Tree; id: string } {
  const node = tree.nodes[nodeId];
  if (!node.parentId) throw new Error("Nothing to stress-test at the start");
  const title = node.result?.occurrences.find((o) => o.key === occurrenceKey)?.title ?? occurrenceKey;
  return decide(sc, tree, node.parentId, idsOf(node).length > 1 ? idsOf(node) : node.decisionId, { force: occurrenceKey, label: `Stress test · ${title}` });
}

export function optionsAt(sc: Scenario, tree: Tree, nodeId: string) {
  bindScenario(sc);
  const n = tree.nodes[nodeId];
  return n.result?.options ?? startOptions(sc, n.state);
}

export interface Comparison {
  rows: { id: string; label: string; group: string; a: number; b: number; unit?: string; digits?: number; goodUp?: boolean }[];
  flags: { onlyA: string[]; onlyB: string[] };
  tensions: { onlyA: string[]; onlyB: string[] };
  decisions: { a: string[]; b: string[] };
  capsAvg: { a: number; b: number };
}

export function compare(sc: Scenario, tree: Tree, aId: string, bId: string): Comparison {
  bindScenario(sc);
  const A = tree.nodes[aId].state;
  const B = tree.nodes[bId].state;
  const name = (id: string) => sc.actors.find((x) => x.id === id)?.name ?? id;
  const tn = (s: typeof A) => s.tensions.map((t) => `${name(t.a)} vs ${name(t.b)}`);
  const title = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  return {
    rows: sc.vars.filter((v) => v.show !== false && v.group !== "hidden").map((v) => ({ id: v.id, label: v.label, group: v.group, a: A.v[v.id] ?? 0, b: B.v[v.id] ?? 0, unit: v.unit, digits: v.digits, goodUp: v.goodUp })),
    flags: { onlyA: A.flags.filter((f) => !B.flags.includes(f)), onlyB: B.flags.filter((f) => !A.flags.includes(f)) },
    tensions: { onlyA: tn(A).filter((x) => !tn(B).includes(x)), onlyB: tn(B).filter((x) => !tn(A).includes(x)) },
    decisions: { a: A.decided.map(title), b: B.decided.map(title) },
    capsAvg: { a: capsAverage(sc, A), b: capsAverage(sc, B) },
  };
}
