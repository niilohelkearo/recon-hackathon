import { describe, expect, it } from "vitest";
import { decide, newTree, optionsAt, stageView, type StageView, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";

const FRICTIONS = ["internal", "talent", "language", "legal", "stakeholder", "capacity", "market"];
const STAKEHOLDERS = ["employees", "suppliers", "partners", "authorities", "competitors", "leadership", "customers"];

/** Walk n steps, always taking the view's first carousel decision. */
function walk(n: number, seed = "recon"): { tree: Tree; ids: string[]; views: StageView[] } {
  let tree = newTree(sc, seed);
  let id = tree.rootId;
  const ids = [id];
  const views = [stageView(sc, tree, id)];
  for (let i = 0; i < n; i++) {
    ({ tree, id } = decide(sc, tree, id, views[views.length - 1].decisions[0].id));
    ids.push(id);
    views.push(stageView(sc, tree, id));
  }
  return { tree, ids, views };
}

function checkShape(v: StageView) {
  expect(v.decisions.length).toBeGreaterThan(0);
  expect(v.decisions.length).toBeLessThanOrEqual(7);
  expect(v.decisions[0].weight).toBe(1);
  for (let i = 0; i < v.decisions.length; i++) {
    const d = v.decisions[i];
    expect(d.weight).toBeGreaterThanOrEqual(0.15);
    expect(d.weight).toBeLessThanOrEqual(1);
    if (i > 0) expect(d.weight).toBeLessThanOrEqual(v.decisions[i - 1].weight);
    expect(d.realisation).toBeGreaterThanOrEqual(0);
    expect(d.realisation).toBeLessThanOrEqual(1);
    expect(d.frictions.length).toBeGreaterThan(0);
    for (const f of d.frictions) expect(FRICTIONS).toContain(f);
  }
  expect(v.threats.items.length).toBeGreaterThan(0);
  expect(v.threats.items.length).toBeLessThanOrEqual(8);
  for (let i = 1; i < v.threats.items.length; i++) expect(v.threats.items[i].severity).toBeLessThanOrEqual(v.threats.items[i - 1].severity);
  expect(v.threats.worldViews).toHaveLength(4);
  expect(new Set(v.threats.worldViews.map((w) => w.kind))).toEqual(new Set(["macro", "labour", "regulatory", "operating"]));
  expect(v.analysis.headline.length).toBeGreaterThan(0);
  expect(v.analysis.keepInMind.length).toBeLessThanOrEqual(3);
  expect(v.previousOptions.length).toBeLessThanOrEqual(4);
  expect(v.data.numbers.length).toBe(sc.headline.length);
  expect(v.data.method.length).toBeGreaterThan(0);
  expect(v.data.sources.length).toBeGreaterThan(0);
  expect(v.data.reasoning.length).toBeGreaterThan(0);
}

describe("stageView: three-way grouping", () => {
  const { tree, ids, views } = walk(4);

  it("has the full shape at the root and after 3 decisions", () => {
    checkShape(views[0]);
    checkShape(views[3]);
    expect(views[0].current).toBeNull();
    expect(views[3].current?.decisionIds.length).toBe(1);
    expect(views[3].data.numbers.some((n) => n.p10 !== undefined && n.p90 !== undefined)).toBe(true);
  });

  it("mixes at least 3 categories at the root, and at least two non-physical options at every step", () => {
    expect(new Set(views[0].decisions.map((d) => d.category)).size).toBeGreaterThanOrEqual(3);
    for (const v of views) expect(v.decisions.filter((d) => d.category !== "physical").length).toBeGreaterThanOrEqual(2);
  });

  it("advances straight from the view's decision ids for 4 consecutive steps (no world-view selection)", () => {
    expect(ids).toHaveLength(5);
    for (let i = 1; i < ids.length; i++) {
      expect(tree.nodes[ids[i]].parentId).toBe(ids[i - 1]);
      expect(tree.nodes[ids[i]].decisionId).toBe(views[i - 1].decisions[0].id);
    }
  });

  it("keepInMind has at most 3 tagged insights and is non-empty after a decision", () => {
    for (const v of views) {
      expect(v.analysis.keepInMind.length).toBeLessThanOrEqual(3);
      for (const k of v.analysis.keepInMind) expect(["RISK", "WEAK SPOT", "OPPORTUNITY", "TENSION"]).toContain(k.tag);
    }
    for (const v of views.slice(1)) expect(v.analysis.keepInMind.length).toBeGreaterThan(0);
  });

  it("every threat has a stakeholder or frictions; severity in 0..1", () => {
    for (const v of views) {
      for (const t of v.threats.items) {
        expect(Boolean(t.stakeholder) || t.frictions.length > 0).toBe(true);
        if (t.stakeholder) expect(STAKEHOLDERS).toContain(t.stakeholder);
        for (const f of t.frictions) expect(FRICTIONS).toContain(f);
        expect(t.severity).toBeGreaterThanOrEqual(0);
        expect(t.severity).toBeLessThanOrEqual(1);
      }
    }
  });

  it("world views have shares in 0..1 and are linked to threats in both directions", () => {
    for (const v of views) {
      for (const w of v.threats.worldViews) {
        expect(w.share).toBeGreaterThanOrEqual(0);
        expect(w.share).toBeLessThanOrEqual(1);
        for (const k of w.raises) expect(v.threats.items.find((t) => t.key === k)?.worldViewIds).toContain(w.id);
      }
      expect(v.threats.items.some((t) => t.worldViewIds.length > 0)).toBe(true);
    }
  });

  it("previousOptions are feasible options of the parent that were not taken", () => {
    for (let i = 1; i < views.length; i++) {
      const parentOpts = optionsAt(sc, tree, ids[i - 1]).filter((o) => o.feasible).map((o) => o.id);
      const taken = views[i].current!.decisionIds;
      expect(views[i].previousOptions.length).toBe(Math.min(4, parentOpts.filter((x) => !taken.includes(x)).length));
      for (const p of views[i].previousOptions) {
        expect(parentOpts).toContain(p.id);
        expect(taken).not.toContain(p.id);
      }
    }
    // The root's best options (incl. ones the stub dropped, e.g. the subsidiary) flank the first decision.
    expect(views[1].previousOptions[0].id).toBe(views[0].decisions[1].id);
  });

  it("notPossibleYet groups blocked options by blocker", () => {
    const why = views[0].analysis.notPossibleYet.map((x) => x.why);
    expect(new Set(why).size).toBe(why.length);
    expect(views[0].analysis.notPossibleYet.length).toBeGreaterThan(0);
  });

  it("is deterministic: the same tree gives a deep-equal view (also with a cold cache)", () => {
    const again = walk(4);
    for (let i = 0; i < views.length; i++) expect(again.views[i]).toEqual(views[i]);
    expect(stageView(sc, tree, ids[2])).toEqual(views[2]);
  });

  it("stays within the performance budget (root < 150 ms, cold)", () => {
    const fresh = newTree(sc, "perf-seed");
    const t0 = performance.now();
    stageView(sc, fresh, fresh.rootId);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(150);
    const t1 = performance.now();
    stageView(sc, fresh, fresh.rootId);
    expect(performance.now() - t1).toBeLessThan(5);
  });
});
