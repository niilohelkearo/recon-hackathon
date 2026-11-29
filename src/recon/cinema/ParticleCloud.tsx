// CONTRACT STUB — Task 2 replaces the body with the canvas particle renderer (PROMPT_UI_CINEMATIC §4).
// The props below are the contract: other tasks use them as written. Do not change their meaning.
import type { CSSProperties, ReactNode } from "react";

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
}

export function ParticleCloud({ width, height, children, onClick, className, style, ariaLabel, dim = 1 }: ParticleCloudProps) {
  return (
    <div
      className={className}
      role={onClick ? "button" : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      style={{ position: "relative", width, height, display: "grid", placeItems: "center", borderRadius: "50%", background: `radial-gradient(closest-side, rgba(255,255,255,${0.18 * dim}), transparent)`, ...style }}
    >
      <div style={{ position: "relative", textAlign: "center" }}>{children}</div>
    </div>
  );
}
