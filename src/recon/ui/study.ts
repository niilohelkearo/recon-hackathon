import { decide, newTree, stressTest, type Tree, type TreeNode } from "../engine";
import { thansenFinland as scenario } from "../scenarios/thansen-finland";

export { scenario };
export const categoryNames = {
  people: "People", governance: "Governance", language: "Language", legal: "Legal & contracts",
  physical: "Operations", commercial: "Commercial",
};
export const basisNames = { assumption: "Scenario assumption", empirical: "Evidence-based", model: "Model estimate" };

export function titleOf(node: TreeNode) {
  if (node.kind === "root") return "Starting position";
  if (node.kind === "stress") return node.label;
  return scenario.decisions.find(d => d.id === node.decisionId)?.title ?? "Continue one quarter";
}
export function formatValue(value: number, digits = 0, unit?: string) {
  return unit === "M€" ? `€${value.toFixed(digits)}m` : `${value.toFixed(digits)}${unit ?? ""}`;
}

type Action = { from: string; decision: string | null } | { from: string; occurrence: string };
type Journal = { actions: Action[]; current: string };
export type Session = Journal & { tree: Tree };
const key = "recon.finland.strategy.v1";

export function fresh(): Session {
  const tree = newTree(scenario, "board-study");
  return { tree, current: tree.rootId, actions: [] };
}
export function apply(session: Session, action: Action): Session {
  const outcome = "occurrence" in action
    ? stressTest(scenario, session.tree, action.from, action.occurrence)
    : decide(scenario, session.tree, action.from, action.decision);
  return { tree: outcome.tree, current: outcome.id, actions: [...session.actions, action] };
}

export function restore(): Session {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fresh();
    const data: Journal = JSON.parse(raw);
    let session = fresh();
    for (const action of data.actions) session = apply(session, action);
    if (session.tree.nodes[data.current]) session.current = data.current;
    return session;
  } catch {
    return fresh();
  }
}
export function save({actions, current}: Session) {
  localStorage.setItem(key, JSON.stringify({actions, current}));
}
