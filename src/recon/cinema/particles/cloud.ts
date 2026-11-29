// One particle cloud: eased state + canvas drawing. Driven by the shared loop (loop.ts); maths in physics.ts.
import type { FrameEnv, Tickable } from "./loop";
import {
  clamp01,
  easeToward,
  EASE,
  ellipseNorm,
  hashSeed,
  makeParticle,
  materializeProgress,
  particleCount,
  retargetFactor,
  scaleTarget,
  smoothstep,
  vibrationTarget,
  type Particle,
} from "./physics";

export interface CloudProps {
  width: number;
  height: number;
  density: number;
  dim: number;
  accent: boolean;
  interactive: boolean;
  materialize: boolean;
  seed: string;
}

/** The canvas is larger than the box: room for the 1.2× expansion, breathing, drift, vibration and the fog-in. */
const PAD_SCALE = 1.62;
const PAD_PX = 32;
const BUCKET = 16;
const MAX_CSS = 2600;
const MATERIALIZE_S = 0.9;
const TAU = Math.PI * 2;

/** Dot sprites are pre-rendered per devicePixelRatio and size step, so each particle is an unscaled blit. */
const SIZE_STEPS = 8;
const SIZE_MIN = 0.78;
const SIZE_STEP = 0.28;
const DOT_EXTENT = 2.4; // sprite extent / visual diameter (room for the soft falloff)
const GLOW_EXTENT = 8.2;

interface SpriteSet {
  white: HTMLCanvasElement[];
  orange: HTMLCanvasElement[];
  glow: HTMLCanvasElement[];
  /** CSS-px extent of each step's dot and glow sprite. */
  dot: number[];
  halo: number[];
}

const spriteSets = new Map<number, SpriteSet>();

function master(stops: Array<[number, string]>): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, col] of stops) grad.addColorStop(at, col);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return c;
}

function sized(src: HTMLCanvasElement, px: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d");
  if (g) {
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, px, px);
  }
  return c;
}

function spritesFor(dpr: number): SpriteSet {
  const hit = spriteSets.get(dpr);
  if (hit) return hit;
  const dot = (rgb: string) => master([[0, `rgba(${rgb},1)`], [0.34, `rgba(${rgb},1)`], [0.58, `rgba(${rgb},0.42)`], [1, `rgba(${rgb},0)`]]);
  const w = dot("255,255,255");
  const o = dot("255,107,0");
  const gl = master([[0, "rgba(255,107,0,0.3)"], [0.4, "rgba(255,107,0,0.1)"], [1, "rgba(255,107,0,0)"]]);
  const set: SpriteSet = { white: [], orange: [], glow: [], dot: [], halo: [] };
  for (let i = 0; i < SIZE_STEPS; i++) {
    const size = SIZE_MIN + i * SIZE_STEP;
    const px = Math.max(3, Math.ceil(size * DOT_EXTENT * dpr));
    const gpx = Math.ceil(size * GLOW_EXTENT * dpr);
    set.white.push(sized(w, px));
    set.orange.push(sized(o, px));
    set.glow.push(sized(gl, gpx));
    set.dot.push(px / dpr);
    set.halo.push(gpx / dpr);
  }
  spriteSets.set(dpr, set);
  return set;
}

const sizeStep = (size: number): number => Math.min(SIZE_STEPS - 1, Math.max(0, Math.round((size - SIZE_MIN) / SIZE_STEP)));

/** Unit-circle haze gradients (scaled to the ellipse at draw time): the fog the particles float in. */
function haze(ctx: CanvasRenderingContext2D, rgb: string): CanvasGradient {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  // Samples of exp(-r² / (2·0.43²)), faded to exactly 0 at the rim: no outline.
  const stops: Array<[number, number]> = [[0, 1], [0.15, 0.94], [0.3, 0.78], [0.45, 0.58], [0.6, 0.38], [0.75, 0.2], [0.88, 0.08], [1, 0]];
  for (const [at, a] of stops) g.addColorStop(at, `rgba(${rgb},${a})`);
  return g;
}

export class CloudSim implements Tickable {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private p: CloudProps;
  private seed: number;
  private particles: Particle[] = [];

  // Eased state.
  private fx = 1; // drawn radius / target radius (layout migration)
  private fy = 1;
  private scale = 1; // mouse expansion
  private vib = 0; // micro-vibration amplitude, px
  private dim: number;
  private acc: number;
  private mat = 1; // materialise progress 0..1

  private sizeChanged = false;
  private lastRectW = 0;
  private lastRectH = 0;
  private cssW = 0;
  private cssH = 0;
  private dpr = 0;
  private dens: number; // eased density, drives the haze
  private breatheW: number;
  private breatheP: number;
  private steps: Uint8Array = new Uint8Array(0);
  private hazeWhite: CanvasGradient | null = null;
  private hazeOrange: CanvasGradient | null = null;

  constructor(props: CloudProps) {
    this.p = props;
    this.seed = hashSeed(props.seed);
    this.dim = clamp01(props.dim);
    this.acc = props.accent ? 1 : 0;
    this.dens = clamp01(props.density);
    // Breathing cycle 3–5 s, per cloud, so neighbours never pulse in lockstep.
    const a = (this.seed % 1000) / 1000;
    const b = ((this.seed >>> 10) % 1000) / 1000;
    this.breatheW = TAU / (3 + 2 * a);
    this.breatheP = b * TAU;
  }

  attach(root: HTMLElement, canvas: HTMLCanvasElement): void {
    this.root = root;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.hazeWhite = this.ctx ? haze(this.ctx, "255,255,255") : null;
    this.hazeOrange = this.ctx ? haze(this.ctx, "255,107,0") : null;
    this.mat = this.p.materialize ? 0 : 1;
    this.fx = this.fy = 1;
    this.lastRectW = this.lastRectH = 0;
    this.sizeChanged = false;
    this.cssW = this.cssH = this.dpr = 0;
  }

  detach(): void {
    this.root = null;
    this.canvas = null;
    this.ctx = null;
  }

  setProps(next: CloudProps): void {
    if (next.width !== this.p.width || next.height !== this.p.height) this.sizeChanged = true;
    this.p = next;
  }

  step(env: FrameEnv): void {
    const { root, canvas, ctx } = this;
    if (!root || !canvas || !ctx) return;
    const { width, height } = this.p;
    if (!(width > 0) || !(height > 0)) return;
    const frames = env.frames;
    const rect = root.getBoundingClientRect();

    // Size change: keep the on-screen radius continuous, then migrate (see retargetFactor).
    if (this.sizeChanged) {
      this.sizeChanged = false;
      this.fx = retargetFactor(this.fx, this.lastRectW, rect.width);
      this.fy = retargetFactor(this.fy, this.lastRectH, rect.height);
    }
    this.lastRectW = rect.width;
    this.lastRectH = rect.height;
    this.fx = easeToward(this.fx, 1, 0.1, frames);
    this.fy = easeToward(this.fy, 1, 0.1, frames);

    // Mouse: distance from the on-screen centre, normalised by the on-screen radii (R_base).
    let dn = Number.POSITIVE_INFINITY;
    if (this.p.interactive && env.pointerActive && rect.width > 0 && rect.height > 0) {
      dn = ellipseNorm(env.pointerX - (rect.left + rect.width / 2), env.pointerY - (rect.top + rect.height / 2), rect.width / 2, rect.height / 2);
    }
    this.scale = easeToward(this.scale, scaleTarget(dn), EASE, frames);
    const vibT = env.reducedMotion ? 0 : vibrationTarget(dn);
    this.vib = easeToward(this.vib, vibT, vibT > this.vib ? 0.14 : 0.06, frames);
    this.dim = easeToward(this.dim, clamp01(this.p.dim), EASE, frames);
    this.acc = easeToward(this.acc, this.p.accent ? 1 : 0, EASE, frames);
    this.dens = easeToward(this.dens, clamp01(this.p.density), EASE, frames);
    if (this.mat < 1) this.mat = Math.min(1, this.mat + env.dt / MATERIALIZE_S);

    // Particle population: grow/shrink by fading, never re-spawn.
    const target = particleCount(this.p.density, width, height);
    const ps = this.particles;
    const fresh = ps.length === 0;
    if (this.steps.length < target) {
      const grown = new Uint8Array(Math.max(target, this.steps.length * 2));
      grown.set(this.steps);
      this.steps = grown;
    }
    while (ps.length < target) {
      const q = makeParticle(this.seed, ps.length);
      q.presence = fresh ? 1 : 0;
      this.steps[ps.length] = sizeStep(q.size);
      ps.push(q);
    }
    while (ps.length > target && ps[ps.length - 1].presence < 0.004) ps.pop();

    // Canvas backing store: covers the larger of the current and the target layout.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.min(MAX_CSS, Math.ceil((width * Math.max(1, this.fx) * PAD_SCALE + PAD_PX) / BUCKET) * BUCKET);
    const cssH = Math.min(MAX_CSS, Math.ceil((height * Math.max(1, this.fy) * PAD_SCALE + PAD_PX) / BUCKET) * BUCKET);
    if (cssW !== this.cssW || cssH !== this.cssH || dpr !== this.dpr) {
      this.cssW = cssW;
      this.cssH = cssH;
      this.dpr = dpr;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }

    // Off-screen clouds still ease their state but skip the drawing.
    const offscreen = rect.bottom < -cssH || rect.top > env.viewportH + cssH || rect.right < -cssW || rect.left > env.viewportW + cssW;
    if (offscreen) {
      for (let i = 0; i < ps.length; i++) ps[i].presence = i < target ? 1 : 0;
      return;
    }
    this.draw(ctx, env, target, frames);
  }

  private draw(ctx: CanvasRenderingContext2D, env: FrameEnv, target: number, frames: number): void {
    const ps = this.particles;
    const t = env.t;
    const { cssW, cssH } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const cx = cssW / 2;
    const cy = cssH / 2;
    const rx = (this.p.width / 2) * this.fx;
    const ry = (this.p.height / 2) * this.fy;
    const tb = t * this.breatheW + this.breatheP;
    const pulse = 0.94 + 0.06 * Math.sin(tb); // whole-cloud opacity breath
    const grow = this.scale - 1;
    const vib = this.vib;
    const dim = this.dim;
    const acc = this.acc;
    const mat = this.mat;
    const condensing = mat < 1;
    const calm = env.reducedMotion;
    const presK = 1 - Math.pow(1 - 0.07, frames);
    const set = spritesFor(this.dpr);
    const steps = this.steps;

    // Haze under the particles: one soft gradient, same breath/expansion/dim as the particles.
    const hazeA = (0.035 + 0.075 * this.dens) * dim * pulse * (condensing ? Math.pow(mat, 2) : 1);
    if (hazeA > 0.002 && this.hazeWhite && this.hazeOrange) {
      const hs = 1 + grow;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx * hs * 1.04, ry * hs * 1.04);
      ctx.globalAlpha = hazeA;
      ctx.fillStyle = this.hazeWhite;
      ctx.fillRect(-1, -1, 2, 2);
      if (acc > 0.004) {
        ctx.globalAlpha = hazeA * 0.55 * acc;
        ctx.fillStyle = this.hazeOrange;
        ctx.fillRect(-1, -1, 2, 2);
      }
      ctx.restore();
    }

    for (let i = 0; i < ps.length; i++) {
      const q = ps[i];
      const want = i < target ? 1 : 0;
      if (q.presence !== want) {
        q.presence += (want - q.presence) * presK;
        if (Math.abs(want - q.presence) < 0.003) q.presence = want;
      }
      if (q.presence < 0.004) continue;

      // The breath travels outward from the centre: a slow radial swell, not a uniform zoom.
      let s = (1 + grow * (0.9 + 0.1 * q.r)) * (1 + 0.026 * Math.sin(tb - q.r * 1.2));
      let ux = q.ux;
      let uy = q.uy;
      let a = q.alpha * q.presence * dim * pulse;

      if (condensing) {
        const mi = materializeProgress(mat, q.delay);
        a *= Math.pow(mi, 1.5);
        if (a < 0.003) continue;
        if (!calm) {
          const rest = 1 - smoothstep(mi);
          s *= 1 + (q.spread - 1) * rest;
          const ang = q.swirl * rest;
          const co = Math.cos(ang);
          const si = Math.sin(ang);
          const nx = ux * co - uy * si;
          uy = ux * si + uy * co;
          ux = nx;
        }
      }

      let x = cx + ux * rx * s + q.amp * (0.7 * Math.sin(t * q.f1 + q.p1) + 0.3 * Math.sin(t * q.f2 + q.p2));
      let y = cy + uy * ry * s + q.amp * (0.7 * Math.sin(t * q.f1 * 0.83 + q.p3) + 0.3 * Math.sin(t * q.f2 * 1.19 + q.p4));
      if (vib > 0.01) {
        x += vib * q.vk * Math.sin(t * q.wf + q.v1);
        y += vib * q.vk * Math.sin(t * q.wf * 1.13 + q.v2);
      }

      const k = steps[i];
      const d = set.dot[k];
      const h = d / 2;
      if (q.accent && acc > 0.004) {
        const g = set.halo[k];
        ctx.globalAlpha = a * acc;
        ctx.drawImage(set.glow[k], x - g / 2, y - g / 2, g, g);
        ctx.drawImage(set.orange[k], x - h, y - h, d, d);
        if (acc < 0.996) {
          ctx.globalAlpha = a * (1 - acc);
          ctx.drawImage(set.white[k], x - h, y - h, d, d);
        }
      } else {
        ctx.globalAlpha = a;
        ctx.drawImage(set.white[k], x - h, y - h, d, d);
      }
    }
    ctx.globalAlpha = 1;
  }
}
