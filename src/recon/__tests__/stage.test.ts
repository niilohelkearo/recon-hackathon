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
    // Best of 3 cold roots (fresh seeds), so a loaded CI machine does not flake the budget.
    const times = ["perf-a", "perf-b", "perf-c"].map((seed) => {
      const t = newTree(sc, seed);
      const t0 = performance.now();
      stageView(sc, t, t.rootId);
      return performance.now() - t0;
    });
    expect(Math.min(...times)).toBeLessThan(150);
    const fresh = newTree(sc, "perf-seed");
    stageView(sc, fresh, fresh.rootId);
    const t1 = performance.now();
    stageView(sc, fresh, fresh.rootId);
    expect(performance.now() - t1).toBeLessThan(5);
  });

  it("panel text (Threats, AI analysis, world views) carries no likelihoods: no %, decimals, per cent or runs", () => {
    const RX = /\d\s?%|\d\.\d|per cent|runs\b/;
    const texts = (v: StageView) => [
      v.analysis.headline,
      ...v.analysis.keepInMind.flatMap((k) => [k.text, k.records ?? ""]),
      ...v.analysis.notPossibleYet.flatMap((n) => [n.title, n.why]),
      ...v.threats.items.flatMap((t) => [t.title, t.why, t.signal ?? ""]),
      ...v.threats.worldViews.flatMap((w) => [w.title, w.summary, w.signal ?? ""]),
    ];
    const five = walk(5);
    const demo = demoWalk();
    for (const v of [...five.views, ...demo.views]) for (const t of texts(v)) expect(t, t).not.toMatch(RX);
  });

  it("walks the demo path (branch → country manager → decision rights → 2 pilot stores → continue) from the view's ids", () => {
    const { tree, ids, views } = demoWalk();
    for (let i = 0; i < DEMO.length; i++) {
      const next = DEMO[i];
      if (next) expect(views[i].decisions.map((d) => d.id)).toContain(next);
      expect(tree.nodes[ids[i + 1]].decisionId).toBe(next);
    }
    checkShape(views[views.length - 1]);
  });

  it("store openings (headline moves) are in the top 7 whenever feasible", () => {
    for (const w of [walk(5), demoWalk()]) {
      for (let i = 0; i < w.views.length; i++) {
        const feasible = optionsAt(sc, w.tree, w.ids[i]).filter((o) => o.feasible).map((o) => o.id);
        const hms = sc.decisions.filter((d) => d.headlineMove && feasible.includes(d.id));
        for (const hm of hms) expect(w.views[i].decisions.map((d) => d.id)).toContain(hm.id);
      }
    }
    expect(sc.decisions.filter((d) => d.headlineMove).map((d) => d.id)).toEqual(["pilot_stores", "cluster_stores"]);
  });
});

const DEMO: (string | null)[] = ["fi_branch", "hire_cm", "decision_rights", "pilot_stores", null];

/** The demo path, taking each decision only from the ids the view offers (null = continue a quarter). */
function demoWalk(): { tree: Tree; ids: string[]; views: StageView[] } {
  let tree = newTree(sc);
  let id = tree.rootId;
  const ids = [id];
  const views = [stageView(sc, tree, id)];
  for (const next of DEMO) {
    const offered = views[views.length - 1].decisions.find((d) => d.id === next)?.id ?? null;
    ({ tree, id } = decide(sc, tree, id, next === null ? null : offered ?? next));
    ids.push(id);
    views.push(stageView(sc, tree, id));
  }
  return { tree, ids, views };
}
