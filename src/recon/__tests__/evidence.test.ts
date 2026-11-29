import { describe, expect, it } from "vitest";
import { decide, newTree } from "../engine";
import { thansenFinland as scenario } from "../scenarios/thansen-finland";

describe("evidence behind materially different decisions", () => {
  it("treats the board mandate as synthetic and every shock rate as assumed", () => {
    const tree = newTree(scenario);
    const root = tree.nodes[tree.rootId];
    const mandate = root.result!.findings.find((finding) => finding.id.includes("synthetic board policy"));
    expect(mandate?.basis).toBe("assumption");
    expect(scenario.events.filter((event) => event.basis === "empirical")).toEqual([]);
  });

  it("can launch a documented product line through a Nordic support desk", () => {
    const tree = newTree(scenario);
    const nordic = decide(scenario, tree, tree.rootId, "nordic_language");
    const web = decide(scenario, nordic.tree, nordic.id, "webshop");
    expect(() => decide(scenario, web.tree, web.id, "equipment_range")).toThrow(/KKV/);
    const docs = decide(scenario, web.tree, web.id, "product_guides");
    const launch = decide(scenario, docs.tree, docs.id, "equipment_range");
    const state = launch.tree.nodes[launch.id].state;
    expect(state.flags).toEqual(expect.arrayContaining(["product_guides", "lang_nordic", "equipment_range"]));
    expect(state.flags).not.toContain("finnish_cx");
  });

  it("keeps the market path fixed while leadership records change the analysis", () => {
    const withoutRecords = { ...scenario, records: [] };
    const explore = (sc: typeof scenario) => {
      const tree = newTree(sc, "fixed-board");
      const branch = decide(sc, tree, tree.rootId, "fi_branch");
      const hire = decide(sc, branch.tree, branch.id, "hire_cm");
      return hire.tree.nodes[hire.id];
    };
    const original = explore(scenario);
    const sparse = explore(withoutRecords);
    expect(original.state).toEqual(sparse.state);
    expect(original.result!.occurrences).toEqual(sparse.result!.occurrences);
    expect(original.result!.findings).not.toEqual(sparse.result!.findings);
  });
});
