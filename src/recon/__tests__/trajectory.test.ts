import { describe, expect, it } from "vitest";
import { step } from "../engine/step";
import { decide, newTree, stressTest } from "../engine/tree";
import { thansenFinland as sc } from "../scenarios/thansen-finland";

describe("comparable counterfactuals", () => {
  const samples = { runs: 24 };

  it("gives identical strategies identical outcomes regardless of exploration order", () => {
    const t = newTree(sc, "paired");
    let a = decide(sc, t, t.rootId, "fi_branch", samples);
    let b = decide(sc, a.tree, t.rootId, "fi_branch", samples);
    for (const decision of ["hire_cm", "pilot_stores", null]) {
      a = decide(sc, a.tree, a.id, decision, samples);
      b = decide(sc, b.tree, b.id, decision, samples);
      expect(a.tree.nodes[a.id].state).toEqual(b.tree.nodes[b.id].state);
      expect(a.tree.nodes[a.id].result).toEqual(b.tree.nodes[b.id].result);
    }
  });

  it("gives simultaneous alternatives the same unconditional market shocks", () => {
    const t = newTree(sc);
    const root = t.nodes[t.rootId].state;
    const a = step(sc, root, "fi_branch", "x", "root", samples);
    const b = step(sc, root, "brand_campaign", "x", "root", samples);
    expect(a.runs.map(r => r.keys.has("event:slowdown"))).toEqual(b.runs.map(r => r.keys.has("event:slowdown")));
  });

  it("enforces prerequisites and sample count at the engine boundary", () => {
    const root = newTree(sc).nodes.n0.state;
    expect(() => step(sc, root, "pilot_stores", "x", "root")).toThrow(/Not feasible/);
    expect(() => step(sc, root, null, "x", "root", { runs: 0 })).toThrow(/positive/);
  });

  it("conditions stress tests on a member of the original ensemble", () => {
    const tree = newTree(sc);
    const a = decide(sc, tree, tree.rootId, "brand_campaign", samples);
    const before = a.tree.nodes[a.id].result!;
    const observed = before.occurrences[0];
    expect(observed).toBeDefined();
    const test = stressTest(sc, a.tree, a.id, observed.key);
    const after = test.tree.nodes[test.id].result!;
    expect(after.runs).toBe(before.runs);
    expect(after.spread).toEqual(before.spread);
    expect(after.occurrences.find(o => o.key === observed.key)).toMatchObject({ inSettled: true, share: observed.share });
    expect(() => stressTest(sc, a.tree, a.id, "event:invented")).toThrow(/observed/);
    expect(() => step(sc, tree.nodes.n0.state, null, "x", "root", { ...samples, force: "event:invented" })).toThrow(/No sampled trajectory/);
  });

  it("keeps settled-quarter financials consistent with cash booked at closing", () => {
    const t = newTree(sc);
    const node = decide(sc, t, t.rootId, "brand_campaign", samples);
    const parent = t.nodes[t.rootId].state.v;
    const closed = node.tree.nodes[node.id].state.v;
    expect(closed.cumCash - parent.cumCash).toBeCloseTo(closed.cashFlowQ);
    expect(closed.ebitQ - (closed.capitalCommitted - parent.capitalCommitted)).toBeCloseTo(closed.cashFlowQ);
  });

  it("releases the exclusive service and its revenue stream at the end of year three", () => {
    const t = newTree(sc);
    let node = decide(sc, t, t.rootId, "exclusive_tyre", samples);
    const cashFromContract = node.tree.nodes[node.id].state.v.serviceRevQ;
    for (let i = 1; i <= 12; i++) {
      node = decide(sc, node.tree, node.id, null, { runs: 1 });
      expect(node.tree.nodes[node.id].state.flags.includes("exclusive_tyre")).toBe(i < 12);
    }
    expect(node.tree.nodes[node.id].state.v.serviceRevQ).toBeCloseTo(cashFromContract - 0.25);
  });
});
