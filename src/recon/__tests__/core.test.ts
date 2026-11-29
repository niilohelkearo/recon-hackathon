// Acceptance tests for the ReCon core (docs/recon-core/ARCHITECTURE.md §7, R1–R6).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectTensions, reactionGain } from "../engine/actors";
import { addresses, coverage, NOT_IN_RECORDS } from "../engine/analyst";
import { applyEffects, bindScenario, clone, initialState } from "../engine/state";
import { step } from "../engine/step";
import { changeDecision, compare, decide, newTree, pathTo, stressTest } from "../engine/tree";
import { previewDecision } from "../engine/preview";
import { thansenFinland as sc } from "../scenarios/thansen-finland";

const RUNS = 60;
function walk(ids: (string | null)[], seed = "t") {
  let tree = newTree(sc, seed);
  let id = tree.rootId;
  for (const d of ids) ({ tree, id } = decide(sc, tree, id, d, { runs: RUNS }));
  return { tree, id, node: tree.nodes[id] };
}

describe("R1 state, effects, model", () => {
  it("delayed effects land in the right quarter", () => {
    const { tree, id } = walk(["fi_branch", "pilot_stores"]);
    expect(tree.nodes[id].state.v.stores).toBe(0);
    const next = decide(sc, tree, id, null, { runs: RUNS });
    expect(next.tree.nodes[next.id].state.v.stores).toBe(2);
  });
  it("is deterministic for the same seed and decisions", () => {
    const a = walk(["fi_branch", "hire_cm", null], "same");
    const b = walk(["fi_branch", "hire_cm", null], "same");
    expect(a.node.state.v).toEqual(b.node.state.v);
    expect(a.node.result!.occurrences.map((o) => o.key)).toEqual(b.node.result!.occurrences.map((o) => o.key));
  });
});

describe("R2 incentives drive behaviour; tensions are detected, not scripted", () => {
  it("changing the sales bonus changes the sales team's chosen reaction", () => {
    const { node } = walk(["fi_branch", "pilot_stores", null]);
    const s = node.state;
    const def = sc.actors.find((a) => a.id === "sales")!;
    const best = (st: typeof s) => def.reactions.map((r) => ({ id: r.id, g: reactionGain(sc, st, "sales", r) })).sort((x, y) => y.g - x.g)[0].id;
    expect(best(s)).toBe("discount");
    const t = clone(s);
    applyEffects(t, sc.decisions.find((d) => d.id === "margin_bonus")!.effects, "mid", "test");
    sc.model(t);
    expect(best(t)).toBe("upsell");
  });
  it("hiring a country manager without agreed decision rights creates a tension with Nordic management", () => {
    bindScenario(sc);
    const { node } = walk(["fi_branch"]);
    const after = clone(node.state);
    applyEffects(after, sc.decisions.find((d) => d.id === "hire_cm")!.effects, "mid", "test", true);
    sc.model(after);
    const t = detectTensions(sc, node.state, after, "hire");
    expect(t.map((x) => x.id)).toContain("fi_cm|nordic_mgmt");
  });
  it("a decision without internal conflict creates no tension", () => {
    bindScenario(sc);
    const s = initialState(sc);
    const after = clone(s);
    applyEffects(after, sc.decisions.find((d) => d.id === "fi_branch")!.effects, "mid", "test", true);
    sc.model(after);
    expect(detectTensions(sc, s, after, "branch")).toEqual([]);
  });
  it("agreed decision rights take the power struggle off the table", () => {
    const { node } = walk(["fi_branch", "hire_cm", "decision_rights"]);
    const keys = node.result!.occurrences.map((o) => o.key);
    expect(keys).not.toContain("reaction:nordic_mgmt.keep_control");
    expect(keys).not.toContain("reaction:fi_cm.escalate");
  });
});

describe("R3 many runs, one settled state", () => {
  it("settles on an actual run and reports shares with a basis", () => {
    bindScenario(sc);
    const s0 = walk(["fi_branch"]).node.state;
    const out = step(sc, s0, "hire_cm", "seed", "p", { runs: RUNS });
    expect(out.state).toBe(out.runs[out.result.settledRun].state);
    for (const o of out.result.occurrences) {
      expect(o.share).toBeGreaterThan(0);
      expect(o.share).toBeLessThanOrEqual(1);
      expect(["empirical", "model", "assumption"]).toContain(o.basis);
    }
    expect(out.result.occurrences.some((o) => o.key === "reaction:nordic_mgmt.keep_control")).toBe(true);
  });
});

describe("R4 legal and organisational prerequisites gate decisions", () => {
  it("stores and hiring are blocked without a Finnish entity", () => {
    const t = newTree(sc);
    const opts = t.nodes[t.rootId].result!.options;
    expect(opts.find((o) => o.id === "pilot_stores")!.feasible).toBe(false);
    expect(opts.find((o) => o.id === "hire_cm")!.feasible).toBe(false);
    expect(() => decide(sc, t, t.rootId, "pilot_stores")).toThrow(/legal entity/);
    expect(opts.filter((o) => o.suggested).map((o) => o.id)).toEqual(expect.arrayContaining(["fi_branch"]));
  });
  it("a subsidiary takes a quarter, a branch is immediate", () => {
    expect(walk(["fi_branch"]).node.result!.options.find((o) => o.id === "pilot_stores")!.feasible).toBe(true);
    expect(walk(["fi_subsidiary"]).node.result!.options.find((o) => o.id === "pilot_stores")!.feasible).toBe(false);
    expect(walk(["fi_subsidiary", null]).node.result!.options.find((o) => o.id === "pilot_stores")!.feasible).toBe(true);
  });
  it("the trade programme needs a local leader and Finnish service; binding contracts exclude alternatives", () => {
    const n = walk(["fi_branch", "exclusive_tyre"]).node;
    const b2b = n.result!.options.find((o) => o.id === "b2b_programme")!;
    expect(b2b.blockedBy.join(" ")).toMatch(/country manager/);
    expect(b2b.blockedBy.join(" ")).toMatch(/Finnish service/);
    expect(n.result!.options.find((o) => o.id === "own_tyre_service")!.blockedBy.join(" ")).toMatch(/earlier commitment/);
  });
});

describe("R5 the Analyst ranks by what the records do not already cover", () => {
  it("coverage levels", () => {
    expect(coverage(sc, "competitive_price")).toBeGreaterThan(coverage(sc, "decision_rights"));
    expect(coverage(sc, "decision_rights")).toBe(NOT_IN_RECORDS);
    expect(coverage(sc, "resource_strain")).toBeLessThan(NOT_IN_RECORDS);
  });
  it("suggestions are directional: they must reduce the risk in the model, not just share a topic", () => {
    bindScenario(sc);
    const { node } = walk(["fi_branch", "hire_cm"]);
    const s = node.state;
    const d = (id: string) => sc.decisions.find((x) => x.id === id)!;
    expect(addresses(sc, s, d("decision_rights"), "tension:fi_cm|nordic_mgmt")).toBe(true);
    expect(addresses(sc, s, d("cluster_stores"), "tension:fi_cm|nordic_mgmt")).toBe(false);
    const t = walk(["fi_branch", "pilot_stores", null]).node.state;
    expect(addresses(sc, t, d("finnish_cx"), "event:safety_notice")).toBe(true);
    expect(addresses(sc, t, d("price_below"), "event:safety_notice")).toBe(false);
  });
  it("shows at most three insights and labels the basis", () => {
    const { node } = walk(["fi_branch", "hire_cm"]);
    expect(node.result!.findings.length).toBeLessThanOrEqual(3);
    expect(node.result!.findings[0].records.length).toBeGreaterThan(0);
    expect(node.result!.findings.some((f) => /Nordic management/.test(f.headline))).toBe(true);
  });
});

describe("R6 tree: change an earlier decision, stress test, compare", () => {
  it("changing an earlier decision replays the later ones and skips infeasible ones", () => {
    const { tree, id } = walk(["fi_branch", "hire_cm", "pilot_stores"]);
    const first = pathTo(tree, id)[1];
    const r = changeDecision(sc, tree, first.id, "nordic_hub", id);
    const titles = pathTo(r.tree, r.id).map((n) => n.decisionId);
    expect(titles).toEqual([null, "nordic_hub"]);
    expect(r.skipped.length).toBe(2);
    // A subsidiary registers one quarter later, so the next decisions are not possible yet on that path.
    const r2 = changeDecision(sc, tree, first.id, "fi_subsidiary", id);
    expect(pathTo(r2.tree, r2.id).map((n) => n.decisionId)).toEqual([null, "fi_subsidiary"]);
    expect(r2.tree.nodes[r2.id].notes[0]).toMatch(/skipped/);
    const r3 = changeDecision(sc, tree, pathTo(tree, id)[2].id, "webshop", id);
    expect(pathTo(r3.tree, r3.id).map((n) => n.decisionId)).toEqual([null, "fi_branch", "webshop", "pilot_stores"]);
  });
  it("stress test settles on a run where the risk happens", () => {
    const { tree, id } = walk(["fi_branch", "hire_cm"]);
    const k = tree.nodes[id].result!.occurrences.find((o) => !o.inSettled)?.key;
    if (!k) return;
    const r = stressTest(sc, tree, id, k);
    expect(r.tree.nodes[r.id].kind).toBe("stress");
    expect(r.tree.nodes[r.id].result!.occurrences.find((o) => o.key === k)?.inSettled).toBe(true);
  });
  it("compares two paths", () => {
    const a = walk(["fi_branch", "pilot_stores", null]);
    const t2 = decide(sc, a.tree, pathTo(a.tree, a.id)[1].id, "webshop", { runs: RUNS });
    const c = compare(sc, t2.tree, a.id, t2.id);
    expect(c.decisions.a).toContain("Open 2 pilot stores in the capital area");
    expect(c.rows.find((r) => r.id === "stores")!.a).toBe(2);
  });
  it("preview lists who is affected through their incentives", () => {
    const { node } = walk(["fi_branch"]);
    const p = previewDecision(sc, node.state, "hire_cm");
    expect(p.affected.map((x) => x.actorId)).toEqual(expect.arrayContaining(["nordic_mgmt", "fi_cm"]));
  });
});

describe("engine stays company-agnostic", () => {
  it("has no scenario names in src/recon/engine", () => {
    const dir = join(__dirname, "../engine");
    for (const f of readdirSync(dir)) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(text).not.toMatch(/Thansen|Motonet|Biltema|Finland|Finnish|Nordic/);
    }
  });
});
