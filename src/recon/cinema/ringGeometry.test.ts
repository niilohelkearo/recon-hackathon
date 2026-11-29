import { describe, expect, it } from "vitest";
import { TAU, cloudBox, composePose, flankSlot, freeSlot, frontIndex, nearestTurn, ringAngle, ringPose, ringSlots, stageLayout, topSlot } from "./ringGeometry";

const L = stageLayout(836, 900);

describe("ring geometry", () => {
  it("puts the front slot at the centre, lowest, biggest, sharpest and on top", () => {
    const front = ringPose(0, L.ring);
    const side = ringPose(TAU / 4, L.ring);
    const back = ringPose(TAU / 2, L.ring);
    expect(front.x).toBeCloseTo(L.ring.cx);
    expect(front.depth).toBeCloseTo(1);
    expect(back.depth).toBeCloseTo(-1);
    expect(front.y).toBeGreaterThan(side.y);
    expect(side.y).toBeGreaterThan(back.y);
    expect(front.scale).toBeGreaterThan(side.scale);
    expect(side.scale).toBeGreaterThan(back.scale);
    expect(front.opacity).toBeCloseTo(1);
    expect(back.opacity).toBeLessThan(0.35);
    expect(front.blur).toBeCloseTo(0);
    expect(back.blur).toBeGreaterThan(side.blur);
    expect(front.z).toBeGreaterThan(side.z);
    expect(side.z).toBeGreaterThan(back.z);
  });

  it("is a horizontal ellipse: x = Rx·sin θ, mirrored left and right", () => {
    const r = ringPose(TAU / 8, L.ring);
    const l = ringPose(-TAU / 8, L.ring);
    expect(r.x - L.ring.cx).toBeCloseTo(L.ring.rx * Math.sin(TAU / 8));
    expect(r.x - L.ring.cx).toBeCloseTo(L.ring.cx - l.x);
    expect(r.y).toBeCloseTo(l.y);
    expect(r.scale).toBeCloseTo(l.scale);
    expect(ringPose(TAU / 4, L.ring).x - L.ring.cx).toBeCloseTo(L.ring.rx);
  });

  it("orders z strictly by depth for a full ring of eight", () => {
    const poses = Array.from({ length: 8 }, (_, i) => ringPose(ringAngle(i, 0, 8), L.ring));
    const byZ = [...poses].sort((a, b) => b.z - a.z);
    const byDepth = [...poses].sort((a, b) => b.depth - a.depth);
    expect(byZ.map((p) => p.z)).toEqual(byDepth.map((p) => p.z));
    expect(byZ[0]).toBe(poses[0]);
  });

  it("rotating by one slot brings the next option to the front", () => {
    expect(ringAngle(1, 1, 8)).toBeCloseTo(0);
    expect(ringAngle(0, 1, 8)).toBeCloseTo(-TAU / 8);
    expect(frontIndex(1.2, 8)).toBe(1);
    expect(frontIndex(-1, 8)).toBe(7);
  });

  it("turns the short way round", () => {
    expect(nearestTurn(0, 7, 8)).toBe(-1);
    expect(nearestTurn(0, 3, 8)).toBe(3);
    expect(nearestTurn(0, 4, 8)).toBe(4);
    expect(nearestTurn(-1, 1, 8)).toBe(1);
    expect(nearestTurn(9, 0, 8)).toBe(8);
  });

  it("seats the best option in front, the next ones beside it and the own decision at the far side", () => {
    const slots = ringSlots(7, 8);
    expect(slots).toEqual([0, 1, 7, 2, 6, 3, 5]);
    expect(new Set(slots).size).toBe(7);
    expect(freeSlot(slots, 8)).toBe(4);
    const odd = ringSlots(4, 5);
    expect(new Set(odd).size).toBe(4);
    expect(odd).not.toContain(freeSlot(odd, 5));
    expect(freeSlot([], 1)).toBe(0);
  });

  it("sizes clouds by weight only", () => {
    const big = cloudBox(1);
    const small = cloudBox(0.15);
    expect(big.width).toBeGreaterThan(small.width);
    expect(big.height).toBeGreaterThan(small.height);
    expect(cloudBox(5)).toEqual(big);
  });
});

describe("stage slots and the phase blend", () => {
  it("keeps the top cloud and its flanks inside the centre column at both design sizes", () => {
    for (const [w, h] of [[836, 900], [1240, 1080], [720, 800]] as const) {
      const l = stageLayout(w, h);
      expect(l.topY - l.topH / 2).toBeGreaterThan(0);
      for (let i = 0; i < 4; i++) {
        const f = flankSlot(i, 4, l);
        expect(f.x).toBeGreaterThan(40);
        expect(f.x).toBeLessThan(w - 40);
        expect(Math.sign(f.x - l.cx)).toBe(i % 2 === 0 ? -1 : 1);
      }
      expect(l.ring.cy + l.ring.ry + 110).toBeLessThan(h);
      expect(l.ring.cy - l.ring.ry).toBeGreaterThan(l.topY + l.topH / 2);
    }
  });

  it("flies from the ring pose to the slot as p goes 0 → 1", () => {
    const ring = ringPose(0, L.ring);
    const slot = topSlot(L);
    const at = (p: number) => composePose({ ring, slot, p, out: 0, enter: 1, role: "top", cx: L.cx });
    expect(at(0).y).toBeCloseTo(ring.y);
    expect(at(1).y).toBeCloseTo(slot.y);
    expect(at(0.5).y).toBeCloseTo((ring.y + slot.y) / 2);
    expect(at(0.5).scale).toBeGreaterThan(Math.max(ring.scale, slot.scale));
    expect(at(0.5).z).toBeGreaterThan(ring.z);
    expect(at(1).opacity).toBe(1);
  });

  it("fades in on enter and drifts outward on exit", () => {
    const slot = flankSlot(1, 2, L);
    const base = composePose({ ring: null, slot, p: 1, out: 0, enter: 1, role: "flank", cx: L.cx });
    const entering = composePose({ ring: null, slot, p: 1, out: 0, enter: 0, role: "flank", cx: L.cx });
    const leaving = composePose({ ring: null, slot, p: 1, out: 1, enter: 1, role: "flank", cx: L.cx });
    expect(entering.opacity).toBe(0);
    expect(entering.scale).toBeLessThan(base.scale);
    expect(leaving.opacity).toBe(0);
    expect(leaving.x).toBeGreaterThan(base.x);
  });
});
