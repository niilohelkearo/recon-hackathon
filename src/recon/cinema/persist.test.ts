import { describe, expect, it } from "vitest";
import type { StageView, Tree } from "../engine";
import { BUILD, fingerprint, hash, pack, restore, unpack, usable } from "./persist";

const sc = { id: "demo-scenario", decisions: [{ id: "a" }, { id: "b" }, { id: "c" }] };
const fp = fingerprint(sc);
const tree = { scenarioId: sc.id, seed: "demo", rootId: "n0", counter: 2, nodes: { n0: { id: "n0" }, n1: { id: "n1" } } } as unknown as Tree;
const viewWith = (nodeId: string, n: number) => ({ nodeId, decisions: Array.from({ length: n }, (_, i) => ({ id: `d${i}` })) }) as unknown as StageView;
const ok = (p: { nodeId: string }) => viewWith(p.nodeId, 3);

describe("saved-game fingerprint", () => {
  it("is stable and carries the build, the scenario and the decision list", () => {
    expect(fingerprint(sc)).toBe(fp);
    expect(fp.startsWith(`${BUILD}|${sc.id}|`)).toBe(true);
    expect(hash("a,b,c")).toMatch(/^[0-9a-f]{8}$/);
  });

  it("changes with the build constant, the scenario id and the decision ids (also their order)", () => {
    expect(fingerprint(sc, "older-build")).not.toBe(fp);
    expect(fingerprint({ ...sc, id: "other" })).not.toBe(fp);
    expect(fingerprint({ ...sc, decisions: [{ id: "a" }, { id: "b" }] })).not.toBe(fp);
    expect(fingerprint({ ...sc, decisions: [{ id: "a" }, { id: "b" }, { id: "x" }] })).not.toBe(fp);
    expect(fingerprint({ ...sc, decisions: [{ id: "b" }, { id: "a" }, { id: "c" }] })).not.toBe(fp);
  });
});

describe("restore of a saved game", () => {
  it("resumes a valid game at its node", () => {
    const r = restore(pack(fp, { tree, nodeId: "n1" }), fp, sc.id, ok);
    expect(r?.nodeId).toBe("n1");
    expect(r?.tree.rootId).toBe("n0");
    expect(r?.view.decisions).toHaveLength(3);
  });

  it("rejects nothing, garbage and the old unversioned format", () => {
    expect(unpack(null, fp, sc.id)).toBeNull();
    expect(unpack("", fp, sc.id)).toBeNull();
    expect(unpack("{not json", fp, sc.id)).toBeNull();
    expect(unpack("null", fp, sc.id)).toBeNull();
    expect(unpack("42", fp, sc.id)).toBeNull();
    expect(unpack(JSON.stringify({ tree, nodeId: "n1" }), fp, sc.id)).toBeNull();
  });

  it("rejects a save from another build or another decision list", () => {
    expect(unpack(pack(fingerprint(sc, "older-build"), { tree, nodeId: "n1" }), fp, sc.id)).toBeNull();
    expect(unpack(pack(fingerprint({ ...sc, decisions: [{ id: "a" }] }), { tree, nodeId: "n1" }), fp, sc.id)).toBeNull();
  });

  it("rejects a tree of another scenario, a missing node and a missing root", () => {
    expect(unpack(pack(fp, { tree: { ...tree, scenarioId: "other" }, nodeId: "n1" }), fp, sc.id)).toBeNull();
    expect(unpack(pack(fp, { tree, nodeId: "n9" }), fp, sc.id)).toBeNull();
    expect(unpack(pack(fp, { tree: { ...tree, rootId: "gone" }, nodeId: "n1" }), fp, sc.id)).toBeNull();
    expect(unpack(JSON.stringify({ v: 1, fp, tree: { scenarioId: sc.id }, nodeId: "n1" }), fp, sc.id)).toBeNull();
    expect(unpack(JSON.stringify({ v: 1, fp, tree, nodeId: 1 }), fp, sc.id)).toBeNull();
  });

  it("rejects a restored view with zero decisions, a view of another node and a view that throws", () => {
    const raw = pack(fp, { tree, nodeId: "n1" });
    expect(restore(raw, fp, sc.id, (p) => viewWith(p.nodeId, 0))).toBeNull();
    expect(restore(raw, fp, sc.id, () => viewWith("n0", 3))).toBeNull();
    expect(
      restore(raw, fp, sc.id, () => {
        throw new Error("state of an older engine");
      }),
    ).toBeNull();
    expect(usable(null, "n1")).toBe(false);
    expect(usable(viewWith("n1", 1), "n1")).toBe(true);
  });
});
