import { describe, expect, it } from "vitest";
import { CloudSim, type CloudProps } from "./cloud";
import type { FrameEnv } from "./loop";

const props = (over: Partial<CloudProps> = {}): CloudProps => ({ width: 300, height: 140, density: 0.6, dim: 1, accent: false, interactive: true, materialize: true, seed: "t", ...over });
const env = (now: number): FrameEnv => ({ t: now / 1000, now, dt: 1 / 60, frames: 1, pointerX: 0, pointerY: 0, pointerActive: false, reducedMotion: false, viewportW: 1440, viewportH: 900 });

// Minimal DOM stand-ins (vitest runs in node): only what CloudSim touches before it needs a drawable context.
const fakeLabel = () => ({ style: { opacity: "", transform: "" } }) as unknown as HTMLElement;
const fakeRoot = () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, right: 300, bottom: 140, width: 300, height: 140 }) }) as unknown as HTMLElement;
const fakeCanvas = (ctx: unknown) => ({ getContext: () => ctx, style: {}, width: 0, height: 0 }) as unknown as HTMLCanvasElement;
// A context that exists but whose box is never drawable in these tests (width 0 stops before any drawing call).
const stubCtx = { createRadialGradient: () => ({ addColorStop: () => {} }) };

describe("label reveal is independent of the canvas", () => {
  it("never hides the label when there is no 2D context", () => {
    const label = fakeLabel();
    const sim = new CloudSim(props());
    sim.attach(fakeRoot(), fakeCanvas(null), label);
    expect(label.style.opacity).toBe("");
    sim.step(env(0));
    sim.step(env(2000));
    expect(label.style.opacity).toBe("");
    expect(label.style.transform).toBe("");
  });

  it("fades the label in over 900 ms when a context exists, even if the box cannot be drawn", () => {
    const label = fakeLabel();
    const sim = new CloudSim(props({ width: 0 }));
    sim.attach(fakeRoot(), fakeCanvas(stubCtx), label);
    expect(label.style.opacity).toBe("0");
    sim.step(env(1000));
    sim.step(env(1450));
    const mid = Number(label.style.opacity);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    sim.step(env(1900));
    expect(label.style.opacity).toBe("");
    expect(label.style.transform).toBe("");
  });

  it("leaves the label alone when materialize is off, and restores it on detach", () => {
    const still = fakeLabel();
    const a = new CloudSim(props({ materialize: false }));
    a.attach(fakeRoot(), fakeCanvas(stubCtx), still);
    expect(still.style.opacity).toBe("");

    const hidden = fakeLabel();
    const b = new CloudSim(props());
    b.attach(fakeRoot(), fakeCanvas(stubCtx), hidden);
    expect(hidden.style.opacity).toBe("0");
    b.detach();
    expect(hidden.style.opacity).toBe("");
  });
});
