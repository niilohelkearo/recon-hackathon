import { pathTo, quarterLabel, type Scenario, type Tree } from "./engine";

/** Board memo for one explored path, using only this session's decisions and findings. */
export function boardMemo(sc: Scenario, tree: Tree, nodeId: string): string {
  const path = pathTo(tree, nodeId);
  const current = tree.nodes[nodeId];
  const findings = current.result?.findings ?? [];
  const options = current.result?.options ?? [];
  const risks = findings.filter(f => f.type === "risk" || f.type === "tension" || f.type === "blocked");
  const lines = [`# ${sc.company} · Finland entry`, sc.question, sc.notice];
  const section = (name: string, items: string[], fallback: string) => {
    lines.push("", `## ${name}`, "", ...(items.length ? items.map(item => `- ${item}`) : [fallback]));
  };
  section("Explored plan", path.slice(1).map(n => n.label), "Starting position. No decision has been simulated.");
  section("Next board decision", options.filter(o => o.feasible && o.suggested).map(o => [o.title, o.reason].filter(Boolean).join(" · ")), "Review feasible options at this point in the tree.");
  section("Contingencies", risks.flatMap(f => {
    const response = options.find(o => o.feasible && f.addressedBy.includes(o.id));
    return response ? [`If ${f.signal ?? f.headline}, consider “${response.title}”.`] : [];
  }), "No specific fallback was identified for this quarter.");
  section("Commitment gates", options.filter(o => !o.feasible && o.blockedBy.some(b => !b.includes("Already decided"))).map(o => `${o.title} — ${o.blockedBy.join(". ")}`), "No outstanding prerequisites for the remaining decisions.");
  section("Risks and internal tensions", risks.map(f => `${f.headline}. ${f.why} ${f.records}`), "No material risk was prioritised at this point.");
  section("Signals to watch", [...new Set(findings.flatMap(f => f.signal ? [f.signal] : []))], "No leading indicator attached to the current findings.");
  lines.push("", `Simulated through ${quarterLabel(sc, current.state.quarter)}. Model outputs reflect this scenario's assumptions.`);
  return lines.join("\n") + "\n";
}
