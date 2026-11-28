// U5 diffFromParent: key KPI and state differences between a node and its parent.
// Computed, never written by an LLM. Builds on world/tree.ts `diffStates` (KPIs, actor
// postures/KPIs, market, environment, strategy) and adds the structural changes leadership
// cares about: footprint per city, pipeline, commitments, opportunities, tripwire status,
// assumptions.
import type { StateDiff, WorldState } from "../types";
import { diffStates } from "./tree";

type Change = StateDiff["changes"][number];

function storesByCity(entries: readonly { city: string; stores: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of entries) m.set(e.city, (m.get(e.city) ?? 0) + e.stores);
  return m;
}

function idsAdded<T extends { id: string }>(from: readonly T[], to: readonly T[]): T[] {
  const before = new Set(from.map((x) => x.id));
  return to.filter((x) => !before.has(x.id));
}

function idsRemoved<T extends { id: string }>(from: readonly T[], to: readonly T[]): T[] {
  const after = new Set(to.map((x) => x.id));
  return from.filter((x) => !after.has(x.id));
}

/** Diff of `child` against `parent` (interface: U5 `diffFromParent`). Pure. */
export function diffFromParent(parent: WorldState, child: WorldState): StateDiff {
  const base = diffStates(parent, child);
  const changes: Change[] = [...base.changes];
  const summary: string[] = [...base.summary];
  const cityName = (id: string) => id;

  // Footprint (stores open) per city
  const fa = storesByCity(parent.company.footprint);
  const fb = storesByCity(child.company.footprint);
  for (const city of new Set([...fa.keys(), ...fb.keys()])) {
    const a = fa.get(city) ?? 0;
    const b = fb.get(city) ?? 0;
    if (a === b) continue;
    changes.push({ path: `company.footprint.${city}`, from: a, to: b });
    summary.push(`stores in ${cityName(city)} ${a} → ${b}`);
  }

  // Pipeline (decided, not yet open) per city
  const pa = storesByCity(parent.company.pipeline);
  const pb = storesByCity(child.company.pipeline);
  for (const city of new Set([...pa.keys(), ...pb.keys()])) {
    const a = pa.get(city) ?? 0;
    const b = pb.get(city) ?? 0;
    if (a !== b) changes.push({ path: `company.pipeline.${city}`, from: a, to: b });
  }

  // Commitments: new, and status changes (fulfilled / cancelled / breached)
  const newCommitments = idsAdded(parent.company.commitments, child.company.commitments);
  if (newCommitments.length > 0) {
    changes.push({ path: "company.commitments", from: null, to: newCommitments.map((c) => c.id) });
    summary.push(`${newCommitments.length} new commitment(s)`);
  }
  const prevStatus = new Map(parent.company.commitments.map((c) => [c.id, c.status]));
  for (const c of child.company.commitments) {
    const was = prevStatus.get(c.id);
    if (was !== undefined && was !== c.status) changes.push({ path: `company.commitments.${c.id}.status`, from: was, to: c.status });
  }

  // Opportunities / threats
  const opened = idsAdded(parent.opportunities, child.opportunities);
  const closed = idsRemoved(parent.opportunities, child.opportunities);
  if (opened.length > 0 || closed.length > 0) {
    changes.push({ path: "opportunities", from: parent.opportunities.map((o) => o.id), to: child.opportunities.map((o) => o.id) });
    const threats = opened.filter((o) => o.kind === "threat").length;
    if (opened.length > 0) summary.push(`${opened.length - threats} new opportunit${opened.length - threats === 1 ? "y" : "ies"}, ${threats} new threat(s)`);
    if (closed.length > 0) summary.push(`${closed.length} opportunity/threat(s) closed`);
  }

  // Tripwires (signals): new ones and status changes
  const twBefore = new Map(parent.tripwires.map((t) => [t.id, t]));
  for (const t of child.tripwires) {
    const was = twBefore.get(t.id);
    if (!was) {
      changes.push({ path: `tripwires.${t.id}`, from: null, to: t.status });
    } else if (was.status !== t.status) {
      changes.push({ path: `tripwires.${t.id}.status`, from: was.status, to: t.status });
      if (t.status !== "ok") summary.push(`signal ${t.status}: ${t.signal}`);
    }
  }

  // Assumptions added (agents, feasibility, required assumptions of the move)
  const newAssumptions = idsAdded(parent.company.assumptions, child.company.assumptions);
  if (newAssumptions.length > 0) changes.push({ path: "company.assumptions", from: null, to: newAssumptions.map((a) => a.id) });

  // Round / quarter
  if (parent.meta.round !== child.meta.round) {
    changes.push({ path: "meta.round", from: parent.meta.round, to: child.meta.round });
    changes.push({ path: "meta.quarterLabel", from: parent.meta.quarterLabel, to: child.meta.quarterLabel });
  }

  return { kpis: base.kpis, changes, summary: summary.slice(0, 12) };
}
