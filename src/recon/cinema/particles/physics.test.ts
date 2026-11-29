import { describe, expect, it } from "vitest";
import {
  ACCENT_SHARE,
  ALPHA_MAX,
  ALPHA_MIN,
  AMP_MAX,
  AMP_MIN,
  COUNT_CEIL,
  COUNT_FLOOR,
  easeToward,
  ellipseNorm,
  hashSeed,
  makeParticle,
  materializeProgress,
  particleCount,
  proximity,
  retargetFactor,
  scaleTarget,
  vibrationTarget,
  ZONE,
} from "./physics";

describe("particleCount", () => {
  it("is ≈120 at density 0.15 and ≈900 at density 1 for a 480 px wide cloud", () => {
    expect(particleCount(0.15, 480, 200)).toBe(120);
    expect(particleCount(1, 480, 200)).toBe(900);
  });
  it("grows monotonically with density", () => {
    let prev = 0;
    for (let d = 0.15; d <= 1.0001; d += 0.05) {
      const n = particleCount(d, 480, 200);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });
  it("scales with area", () => {
    expect(particleCount(1, 240, 200)).toBe(450);
    expect(particleCount(1, 480, 100)).toBe(450);
    expect(particleCount(1, 960, 400)).toBe(COUNT_CEIL);
  });
  it("clamps odd input", () => {
    expect(particleCount(-3, 480, 200)).toBe(120);
    expect(particleCount(7, 480, 200)).toBe(900);
    expect(particleCount(Number.NaN, 480, 200)).toBe(120);
    expect(particleCount(0.15, 100, 60)).toBe(COUNT_FLOOR);
    expect(particleCount(1, 0, 200)).toBe(0);
  });
});

describe("ellipse normalisation and the reaction zone", () => {
  it("is 0 at the centre and 1 on the ellipse", () => {
    expect(ellipseNorm(0, 0, 240, 100)).toBe(0);
    expect(ellipseNorm(240, 0, 240, 100)).toBeCloseTo(1);
    expect(ellipseNorm(0, -100, 240, 100)).toBeCloseTo(1);
    expect(ellipseNorm(240 * Math.SQRT1_2, 100 * Math.SQRT1_2, 240, 100)).toBeCloseTo(1);
    expect(ellipseNorm(10, 10, 0, 100)).toBe(Number.POSITIVE_INFINITY);
  });
  it("reacts only inside 1.35 × R_base", () => {
    expect(ZONE).toBe(1.35);
    expect(proximity(1.35)).toBe(0);
    expect(proximity(2)).toBe(0);
    expect(proximity(Number.POSITIVE_INFINITY)).toBe(0);
    expect(proximity(0)).toBe(1);
    expect(scaleTarget(1.4)).toBe(1);
    expect(vibrationTarget(1.4)).toBe(0);
  });
  it("expands to 1.15–1.20× and vibrates ±1–2.5 px, stronger when closer", () => {
    expect(scaleTarget(1.349)).toBeCloseTo(1.15, 2);
    expect(scaleTarget(0)).toBeCloseTo(1.2);
    expect(vibrationTarget(1.349)).toBeCloseTo(AMP_MIN, 2);
    expect(vibrationTarget(0)).toBeCloseTo(AMP_MAX);
    expect(vibrationTarget(0.3)).toBeGreaterThan(vibrationTarget(0.9));
    expect(scaleTarget(0.3)).toBeGreaterThan(scaleTarget(0.9));
  });
});

describe("easeToward", () => {
  it("is scale += (target - scale) * 0.08 per frame", () => {
    expect(easeToward(1, 1.2)).toBeCloseTo(1 + 0.2 * 0.08);
    expect(easeToward(1.2, 1)).toBeCloseTo(1.2 - 0.2 * 0.08);
  });
  it("is frame-rate independent: two half frames equal one frame", () => {
    const half = easeToward(easeToward(1, 1.2, 0.08, 0.5), 1.2, 0.08, 0.5);
    expect(half).toBeCloseTo(easeToward(1, 1.2, 0.08, 1));
  });
  it("converges without overshoot and then rests exactly on the target", () => {
    let s = 1;
    for (let i = 0; i < 300; i++) {
      const next = easeToward(s, 1.2);
      expect(next).toBeGreaterThanOrEqual(s);
      expect(next).toBeLessThanOrEqual(1.2);
      s = next;
    }
    expect(s).toBe(1.2);
  });
});

describe("particles", () => {
  const seed = hashSeed("option-a");
  const ps = Array.from({ length: 2000 }, (_, i) => makeParticle(seed, i));
  it("are deterministic per seed and index", () => {
    expect(makeParticle(seed, 17)).toEqual(ps[17]);
    expect(makeParticle(hashSeed("option-b"), 17)).not.toEqual(ps[17]);
  });
  it("stay inside the ellipse with opacity 0.25–0.95 and drift ±1–2.5 px", () => {
    for (const p of ps) {
      expect(p.r).toBeLessThanOrEqual(1);
      expect(Math.hypot(p.ux, p.uy)).toBeCloseTo(p.r);
      expect(p.alpha).toBeGreaterThanOrEqual(ALPHA_MIN);
      expect(p.alpha).toBeLessThanOrEqual(ALPHA_MAX);
      expect(p.amp).toBeGreaterThanOrEqual(AMP_MIN);
      expect(p.amp).toBeLessThanOrEqual(AMP_MAX);
      expect(p.vk).toBeLessThanOrEqual(1);
    }
  });
  it("are denser in the centre than at the fringe", () => {
    // Equal-area rings: inner disc r < 0.5 vs outer ring 0.866 < r ≤ 1 (each a quarter of the area).
    const inner = ps.filter((p) => p.r < 0.5).length;
    const outer = ps.filter((p) => p.r > Math.sqrt(0.75)).length;
    expect(inner).toBeGreaterThan(outer * 4);
    expect(outer).toBeGreaterThan(0);
  });
  it("tint about 18 % orange when accented", () => {
    const share = ps.filter((p) => p.accent).length / ps.length;
    expect(Math.abs(share - ACCENT_SHARE)).toBeLessThan(0.03);
  });
});

describe("materialise and re-targeting", () => {
  it("staggers particles but finishes all of them at m = 1", () => {
    expect(materializeProgress(0, 0)).toBe(0);
    expect(materializeProgress(0.2, 0.3)).toBe(0);
    expect(materializeProgress(1, 0)).toBe(1);
    expect(materializeProgress(1, 0.3)).toBe(1);
  });
  it("keeps the on-screen radius continuous on a size change", () => {
    // Plain prop change 200 → 400 px: the factor absorbs the jump (drawn radius stays 100 px), then eases to 1.
    expect(retargetFactor(1, 200, 400)).toBeCloseTo(0.5);
    // FLIP: the box is 400 px now but a transform still shows it at 200 px → nothing to absorb.
    expect(retargetFactor(1, 200, 200)).toBe(1);
    // Mid-migration change composes.
    expect(retargetFactor(0.5, 400, 200)).toBeCloseTo(1);
    // No previous measurement: snap.
    expect(retargetFactor(0.7, 0, 300)).toBe(1);
  });
});
