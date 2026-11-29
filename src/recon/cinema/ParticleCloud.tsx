// Canvas particle cloud (PROMPT_UI_CINEMATIC §4): white particle fog in an ellipse, always breathing, reacting to the mouse.
// The props below are the contract: other tasks use them as written. Do not change their meaning.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { CloudSim, type CloudProps } from "./particles/cloud";
import { registerCloud } from "./particles/loop";

export interface ParticleCloudProps {
  /** Box size in CSS px. The cloud is an ellipse inscribed in this box. May change over time (smooth re-layout). */
  width: number;
  height: number;
  /** 0..1: particle count/density. 1 = dense big fog (most likely option), 0.15 = sparse (least likely). */
  density: number;
  /** Multiplies particle opacity (0..1). History options use ~0.3. Default 1. */
  dim?: number;
  /** Tint part of the particles orange (#FF6B00) — focused / active cloud. Default false. */
  accent?: boolean;
  /** Reacts to the mouse (vibration + expansion, §4.2–4.3). Default true. */
  interactive?: boolean;
  /** Condense from fog on mount (ease-in + scale-up, §2.4). Default true. */
  materialize?: boolean;
  /** Deterministic particle layout. */
  seed?: string;
  /** Centered label/content drawn above the particles (DOM, not canvas). */
  children?: ReactNode;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  /** Additive (Task 2): ref to the root element, e.g. for measuring or `motion.create(ParticleCloud)`. */
  ref?: Ref<HTMLDivElement>;
}

const canvasStyle: CSSProperties = { position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", pointerEvents: "none" };
// The label sits on the densest part of the fog: a black halo keeps white type readable without a box behind it.
const labelStyle: CSSProperties = { position: "relative", textAlign: "center", maxWidth: "76%", textShadow: "0 0 3px #000, 0 0 10px #000, 0 0 18px rgba(0,0,0,0.85)" };

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

export function ParticleCloud({
  width,
  height,
  density,
  dim = 1,
  accent = false,
  interactive = true,
  materialize = true,
  seed,
  children,
  onClick,
  className,
  style,
  ariaLabel,
  ref,
}: ParticleCloudProps) {
  const autoSeed = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<CloudSim | null>(null);
  const [focused, setFocused] = useState(false);
  const clickable = typeof onClick === "function";
  const cloudSeed = seed ?? autoSeed;

  // Keyboard focus shows as the accent tint (plus a faint ring), the same language as an active choice.
  const props: CloudProps = { width, height, density, dim, accent: accent || focused, interactive, materialize, seed: cloudSeed };
  const latest = useRef(props);
  latest.current = props;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const sim = new CloudSim(latest.current);
    sim.attach(root, canvas);
    simRef.current = sim;
    const unregister = registerCloud(sim);
    return () => {
      unregister();
      sim.detach();
      simRef.current = null;
    };
  }, [cloudSeed]);

  useLayoutEffect(() => {
    simRef.current?.setProps(latest.current);
  });

  // The label arrives with the fog: fade + slight scale-up over the same 900 ms.
  useEffect(() => {
    const el = labelRef.current;
    if (!materialize || !el || typeof el.animate !== "function") return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const anim = el.animate(
      [
        { opacity: 0, transform: calm ? "none" : "scale(0.94)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 900, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
    );
    return () => anim.cancel();
    // Mount-only by design: toggling `materialize` later must not replay the entrance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onClick || e.target !== e.currentTarget || e.repeat) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <div
      ref={(el) => {
        rootRef.current = el;
        assignRef(ref, el);
      }}
      className={className}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={clickable ? onKeyDown : undefined}
      onFocus={clickable ? (e) => setFocused(e.target === e.currentTarget && e.currentTarget.matches(":focus-visible")) : undefined}
      onBlur={clickable ? () => setFocused(false) : undefined}
      style={{
        position: "relative",
        width,
        height,
        display: "grid",
        placeItems: "center",
        borderRadius: "50%",
        cursor: clickable ? "pointer" : undefined,
        outline: focused ? "1px solid rgba(255,107,0,0.55)" : "none",
        outlineOffset: 6,
        WebkitTapHighlightColor: "transparent",
        ...style,
      }}
    >
      <canvas ref={canvasRef} aria-hidden="true" style={canvasStyle} />
      <div ref={labelRef} style={labelStyle}>
        {children}
      </div>
    </div>
  );
}
