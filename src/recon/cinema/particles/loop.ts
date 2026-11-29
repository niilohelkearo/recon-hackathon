// One shared requestAnimationFrame loop + one pointer listener for every mounted cloud.

export interface FrameEnv {
  /** Seconds of animated time (does not advance while the tab is hidden). */
  t: number;
  /** Wall clock of this frame in ms. */
  now: number;
  /** Seconds since the previous frame (capped). */
  dt: number;
  /** Elapsed time in 60 Hz frames (dt × 60), for frame-rate independent easing. */
  frames: number;
  pointerX: number;
  pointerY: number;
  pointerActive: boolean;
  reducedMotion: boolean;
  viewportW: number;
  viewportH: number;
}

export interface Tickable {
  step(env: FrameEnv): void;
}

const clouds = new Set<Tickable>();
const env: FrameEnv = { t: 0, now: 0, dt: 1 / 60, frames: 1, pointerX: 0, pointerY: 0, pointerActive: false, reducedMotion: false, viewportW: 0, viewportH: 0 };

/** Dev-only counters (read by the demo page). */
export const loopStats = { clouds: 0, frames: 0, avgStepMs: 0 };

let raf = 0;
let last = 0;
let listening = false;

function tick(): void {
  raf = requestAnimationFrame(tick);
  // performance.now() rather than the rAF timestamp: it also follows a virtual clock (headless screenshots).
  const now = performance.now();
  const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
  last = now;
  env.t += dt;
  env.now = now;
  env.dt = dt;
  env.frames = dt * 60;
  env.viewportW = window.innerWidth;
  env.viewportH = window.innerHeight;
  for (const c of clouds) c.step(env);
  const ms = performance.now() - now;
  loopStats.frames++;
  loopStats.avgStepMs += (ms - loopStats.avgStepMs) * 0.05;
}

function start(): void {
  if (raf || clouds.size === 0 || document.hidden) return;
  last = 0;
  raf = requestAnimationFrame(tick);
}

function stop(): void {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener(
    "pointermove",
    (e) => {
      env.pointerX = e.clientX;
      env.pointerY = e.clientY;
      env.pointerActive = true;
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", () => {
    env.pointerActive = false;
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (mq) {
    env.reducedMotion = mq.matches;
    mq.addEventListener?.("change", (e) => {
      env.reducedMotion = e.matches;
    });
  }
}

/** Adds a cloud to the shared loop; returns the unregister function. */
export function registerCloud(cloud: Tickable): () => void {
  listen();
  clouds.add(cloud);
  loopStats.clouds = clouds.size;
  start();
  return () => {
    clouds.delete(cloud);
    loopStats.clouds = clouds.size;
    if (clouds.size === 0) stop();
  };
}
