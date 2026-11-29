// One cloud of the stage and the ring controls (§5B, §2). Every cloud in the centre column is a StageCloud:
// on the ring it follows the ring's rotation; when a decision is made the same cloud (same particles) blends
// into the top slot or a flank slot, so the chosen option really flies up and becomes the title.
import { animate, motion, useMotionValue, type MotionValue } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { OwnDecision } from "./OwnDecision";
import { ParticleCloud } from "./ParticleCloud";
import { cloudLook, slotFor, type Role } from "./TopCloud";
import { composePose, ringAngle, ringPose, type StageLayout } from "./ringGeometry";

export interface RingRef {
  /** Rotation of the ring in slots (fractional mid-spin). */
  rot: MotionValue<number>;
  /** Where the spring is heading. */
  target: number;
  count: number;
}

export interface StageEntity {
  key: string;
  kind: "decision" | "own" | "title";
  id?: string;
  title: string;
  weight: number;
  role: Role;
  /** Dissolving: keeps its last role's look while it fades. */
  gone: boolean;
  goneAt?: number;
  ring?: RingRef;
  ringIndex: number;
  slot: number;
  slotCount: number;
  /** ms before it condenses from fog. */
  delay: number;
  /** ms before it starts leaving the ring. */
  moveDelay: number;
}

/** Physics of the phase transition: a soft, slightly underdamped spring that settles in about a second. */
const FLIGHT = { type: "spring", stiffness: 26, damping: 8.4, mass: 1, restDelta: 0.001, restSpeed: 0.001 } as const;
const SETTLE = { type: "spring", stiffness: 60, damping: 14, mass: 1 } as const;
export const SPIN = { type: "spring", stiffness: 60, damping: 13, mass: 1, restDelta: 0.001, restSpeed: 0.001 } as const;

interface StageCloudProps {
  entity: StageEntity;
  layout: StageLayout;
  front: boolean;
  locked: boolean;
  onPick: (ringIndex: number) => void;
  onCommit: (entity: StageEntity) => void;
}

export function StageCloud({ entity: e, layout, front, locked, onPick, onCommit }: StageCloudProps) {
  const still = useMotionValue(0);
  const rot = e.ring?.rot ?? still;
  const p = useMotionValue(e.role === "ring" ? 0 : 1);
  const out = useMotionValue(0);
  const enter = useMotionValue(0);
  const target = slotFor(e.role, e.slot, e.slotCount, layout);
  const sx = useMotionValue(target?.x ?? layout.cx);
  const sy = useMotionValue(target?.y ?? layout.topY);
  const ss = useMotionValue(target?.scale ?? 1);
  const placed = useRef(target !== null);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const opacity = useMotionValue(0);
  const filter = useMotionValue("none");
  const zIndex = useMotionValue(0);
  const [shown, setShown] = useState(e.delay <= 0);

  // Condense from fog, staggered.
  useEffect(() => {
    const t = window.setTimeout(() => setShown(true), e.delay);
    const a = animate(enter, 1, { duration: 0.78, delay: e.delay / 1000, ease: [0.5, 0, 0.2, 1] });
    return () => {
      window.clearTimeout(t);
      a.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The slot follows layout and slot changes with a spring; the first placement is direct.
  const tx = target?.x;
  const ty = target?.y;
  const ts = target?.scale;
  useLayoutEffect(() => {
    if (tx === undefined || ty === undefined || ts === undefined) return;
    if (!placed.current || p.get() <= 0) {
      placed.current = true;
      sx.set(tx);
      sy.set(ty);
      ss.set(ts);
      return;
    }
    const as = [animate(sx, tx, SETTLE), animate(sy, ty, SETTLE), animate(ss, ts, SETTLE)];
    return () => as.forEach((a) => a.stop());
  }, [tx, ty, ts, p, sx, sy, ss]);

  // Leave the ring: fly to the slot.
  useEffect(() => {
    if (e.role === "ring" || p.get() >= 1) return;
    const a = animate(p, 1, { ...FLIGHT, delay: e.moveDelay / 1000 });
    return () => a.stop();
  }, [e.role, e.moveDelay, p]);

  // Dissolve.
  useEffect(() => {
    if (!e.gone) return;
    const a = animate(out, 1, { duration: 0.62, ease: [0.22, 1, 0.36, 1] });
    return () => a.stop();
  }, [e.gone, out]);

  // One pose from all inputs, written straight to motion values: no React render while things move.
  useLayoutEffect(() => {
    const update = () => {
      const ring = e.ring ? ringPose(ringAngle(e.ringIndex, rot.get(), e.ring.count), layout.ring) : null;
      const slot = placed.current ? { x: sx.get(), y: sy.get(), scale: ss.get() } : null;
      const s = composePose({ ring, slot, p: p.get(), out: out.get(), enter: enter.get(), role: e.role, cx: layout.cx });
      x.set(s.x);
      y.set(s.y);
      scale.set(s.scale);
      opacity.set(s.opacity);
      filter.set(s.blur > 0.08 ? `blur(${s.blur.toFixed(2)}px)` : "none");
      zIndex.set(s.z);
    };
    update();
    const subs = [rot, p, out, enter, sx, sy, ss].map((mv) => mv.on("change", update));
    return () => subs.forEach((off) => off());
  });

  const look = cloudLook(e.role, e.kind, e.weight, layout, front && !locked && !e.gone);
  const onRing = e.role === "ring" && !e.gone;
  const ownActive = e.kind === "own" && onRing && front && !locked;
  // A pointer click must not leave focus on the cloud (tabIndex 0): the next Enter belongs to the front option.
  // The keyboard path calls with no event, so keyboard users keep their focus.
  const blurOnPointer = (ev?: MouseEvent<HTMLElement>) => {
    if (ev && ev.detail > 0) ev.currentTarget.blur();
  };
  const click = !onRing || locked || ownActive ? undefined : front ? (ev?: MouseEvent<HTMLElement>) => { blurOnPointer(ev); onCommit(e); } : (ev?: MouseEvent<HTMLElement>) => { blurOnPointer(ev); onPick(e.ringIndex); };

  return (
    <motion.div className="cx-ent" data-role={e.role} data-kind={e.kind} data-front={(onRing && front) || undefined} data-gone={e.gone || undefined} data-live={click ? true : undefined} style={{ x, y, scale, opacity, zIndex }}>
      <div className="cx-ent-centre">
        {shown && (
          <ParticleCloud
            {...look}
            materialize
            seed={e.id ?? e.title}
            className="cx-cloud"
            onClick={click}
            ariaLabel={e.kind === "own" ? "Write your own decision" : onRing ? (front ? `Decide: ${e.title}` : `Bring to the front: ${e.title}`) : e.title}
          >
            {/* Depth of field on the type only: blurring a canvas that redraws every frame costs frames. */}
            <motion.div className="cx-content" style={{ filter }}>
              {e.kind === "own" ? <OwnDecision active={ownActive} /> : <span className="cx-label" data-long={e.title.length > 72 || undefined}>{e.title}</span>}
            </motion.div>
          </ParticleCloud>
        )}
      </div>
    </motion.div>
  );
}

/** Thin, very quiet arrows at the far edges of the centre column. */
export function CarouselArrows({ y, disabled, onTurn }: { y: number; disabled: boolean; onTurn: (dir: -1 | 1) => void }) {
  // A pointer click does not leave focus on the arrow: the next Enter decides, it does not turn the ring again.
  const turn = (ev: MouseEvent<HTMLButtonElement>, dir: -1 | 1) => {
    if (ev.detail > 0) ev.currentTarget.blur();
    onTurn(dir);
  };
  return (
    <>
      <button type="button" className="cx-arrow cx-arrow-left" style={{ top: y }} disabled={disabled} aria-label="Previous option" onClick={(ev) => turn(ev, -1)}>
        <svg width="14" height="28" viewBox="0 0 14 28" fill="none" aria-hidden="true">
          <path d="M12 2 2 14l10 12" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button type="button" className="cx-arrow cx-arrow-right" style={{ top: y }} disabled={disabled} aria-label="Next option" onClick={(ev) => turn(ev, 1)}>
        <svg width="14" height="28" viewBox="0 0 14 28" fill="none" aria-hidden="true">
          <path d="m2 2 10 12L2 26" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </>
  );
}
