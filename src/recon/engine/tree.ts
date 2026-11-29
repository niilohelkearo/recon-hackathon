// Decision tree: immutable nodes = states after a decision. Change an earlier decision (with replay of the
// later ones), stress-test a risk, compare two paths. No forced choice between futures.
import { analyse, startOptions } from "./analyst";
import { bindScenario, capsAverage, initialState, quarterLabel } from "./state";
import { feasibility, step } from "./step";
import type { Scenario, Tree, TreeNode } from "./types";

export function newTree(sc: Scenario, seed = "recon"): Tree {
  bindScenario(sc);
  const state = initialState(sc);
  const base = { decisionId: "start", runs: 0, settledRun: 0, occurrences: [], spread: {} };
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

/** Take a decision (or `null` = continue one quarter) from a node. Returns the new tree and node id. */
export function decide(sc: Scenario, tree: Tree, fromId: string, decisionId: string | null, opts: { force?: string; label?: string; runs?: number } = {}): { tree: Tree; id: string } {
  bindScenario(sc);
  const from = tree.nodes[fromId];
  const d = decisionId ? sc.decisions.find((x) => x.id === decisionId) : null;
  if (!from) throw new Error(`Unknown decision point ${fromId}`);
  if (tree.scenarioId !== sc.id) throw new Error("Decision tree belongs to a different scenario");
  const out = step(sc, from.state, decisionId, tree.seed, `quarter-${from.state.quarter}`, opts);
  const result = { ...out.result, ...analyse(sc, out.state, out.result) };
  const label = opts.label ?? `${quarterLabel(sc, out.state.quarter)} · ${d ? d.title : "Continue without a new decision"}`;
  return addNode(tree, { parentId: fromId, decisionId, kind: opts.force ? "stress" : d ? "decision" : "continue", label, state: out.state, result, notes: [] });
}

/**
 * Change an earlier decision: a sibling of `nodeId` with `decisionId`, then (if `replay`) the later decisions
 * of the path from `nodeId` to `leafId` are re-applied in order. Infeasible ones are skipped with a note.
 */
export function changeDecision(sc: Scenario, tree: Tree, nodeId: string, decisionId: string | null, leafId: string, replay = true): { tree: Tree; id: string; skipped: string[] } {
  const node = tree.nodes[nodeId];
  if (!node.parentId) throw new Error("The start cannot be changed");
  let { tree: t, id } = decide(sc, tree, node.parentId, decisionId, { runs: node.result?.runs });
  const skipped: string[] = [];
  if (replay) {
    const path = pathTo(tree, leafId);
    const i = path.findIndex((n) => n.id === nodeId);
    for (const later of i >= 0 ? path.slice(i + 1) : []) {
      if (later.kind === "stress") continue;
      const d = later.decisionId ? sc.decisions.find((x) => x.id === later.decisionId) : null;
      if (d && feasibility(sc, t.nodes[id].state, d).length) {
        skipped.push(d.title);
        continue;
      }
      ({ tree: t, id } = decide(sc, t, id, later.decisionId, { runs: later.result?.runs }));
    }
    if (skipped.length) t = { ...t, nodes: { ...t.nodes, [id]: { ...t.nodes[id], notes: [...t.nodes[id].notes, `Not possible on this path, skipped: ${skipped.join("; ")}`] } } };
  }
  return { tree: t, id, skipped };
}

/** Stress test: same decision from the same state, but settle on a run where the given occurrence happens. */
export function stressTest(sc: Scenario, tree: Tree, nodeId: string, occurrenceKey: string): { tree: Tree; id: string } {
  const node = tree.nodes[nodeId];
  if (!node.parentId) throw new Error("Nothing to stress-test at the start");
  const occurrence = node.result?.occurrences.find((o) => o.key === occurrenceKey);
  if (!occurrence) throw new Error("Select an occurrence observed at this decision point");
  return decide(sc, tree, node.parentId, node.decisionId, { force: occurrenceKey, runs: node.result?.runs, label: `Stress test · ${occurrence.title}` });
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
