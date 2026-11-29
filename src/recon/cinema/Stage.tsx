// The centre column (§1, §2, §5A, §5B, §5E): top cloud with dim history flanks, the round-table ring of option
// clouds, and the phase transition that turns the chosen option into the new top cloud.
import { AnimatePresence, animate, motion, motionValue } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { StageView } from "../engine";
import { CarouselArrows, SPIN, StageCloud, type RingRef, type StageEntity } from "./Carousel";
import type { StepOutcome } from "./useGame";
import { freeSlot, mod, nearestTurn, ringAngle, ringSlots, stageLayout } from "./ringGeometry";

interface StageProps {
  view: StageView;
  /** Resolves once the new view is in place, or says why it is not. */
  onDecide: (decisionId: string) => Promise<StepOutcome>;
  onReset: () => void;
  dataOpen: boolean;
  onToggleData: () => void;
}

const FLANKS = 4;
const GONE_MS = 720;
const NOTICE_MS = 4200;
const DECIDE_FAILED = "That decision could not be taken. Choose another option, or start a new game.";
let uid = 0;
const nextKey = () => `c${++uid}`;

const blank = { weight: 0, gone: false, ringIndex: 0, slot: 0, slotCount: 1, delay: 0, moveDelay: 0 } as const;

function makeRing(view: StageView, baseDelay: number): { ring: RingRef; ents: StageEntity[] } {
  const count = view.decisions.length + 1;
  const ring: RingRef = { rot: motionValue(0), target: 0, count };
  const slots = ringSlots(view.decisions.length, count);
  const ents: StageEntity[] = view.decisions.map((d, i) => ({ ...blank, key: nextKey(), kind: "decision", id: d.id, title: d.title, weight: d.weight, role: "ring", ring, ringIndex: slots[i], delay: baseDelay + i * 70 }));
  ents.push({ ...blank, key: nextKey(), kind: "own", title: "Write your own decision", weight: 0.2, role: "ring", ring, ringIndex: freeSlot(slots, count), delay: baseDelay + view.decisions.length * 70 });
  return { ring, ents };
}

function makeFlank(o: { id: string; title: string }, slot: number, slotCount: number, delay: number): StageEntity {
  return { ...blank, key: nextKey(), kind: "decision", id: o.id, title: o.title, role: "flank", slot, slotCount, delay };
}

function freshStage(view: StageView, baseDelay: number): { ring: RingRef; ents: StageEntity[] } {
  const prev = view.previousOptions.slice(0, FLANKS);
  const made = makeRing(view, baseDelay + 220);
  const top: StageEntity = { ...blank, key: nextKey(), kind: "title", title: view.current?.title ?? view.question, role: "top", delay: baseDelay };
  return { ring: made.ring, ents: [top, ...prev.map((o, i) => makeFlank(o, i, prev.length, baseDelay + 140 + i * 60)), ...made.ents] };
}

const dissolve = (e: StageEntity, now: number): StageEntity => (e.gone ? e : { ...e, gone: true, goneAt: now });

function guessSize(): { w: number; h: number } {
  const vw = Math.max(1280, window.innerWidth);
  const panel = Math.min(340, Math.max(280, vw * 0.21));
  return { w: vw - 2 * panel, h: window.innerHeight };
}

export function Stage({ view, onDecide, onReset, dataOpen, onToggleData }: StageProps) {
  const root = useRef<HTMLElement>(null);
  const [size, setSize] = useState(guessSize);
  const layout = stageLayout(size.w, size.h);

  const [boot] = useState(() => freshStage(view, 0));
  const [ents, setEnts] = useState<StageEntity[]>(boot.ents);
  const ringRef = useRef<RingRef>(boot.ring);
  const [front, setFront] = useState(0);
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  const lock = (v: boolean) => {
    lockedRef.current = v;
    setLocked(v);
  };
  /** Set while a decision is in flight: the next view change is the second half of the phase transition. */
  const inFlight = useRef(false);
  const seenNode = useRef(view.nodeId);
  const viewRef = useRef(view);
  viewRef.current = view;
  /** A calm one-line message in the centre (a decision the engine refused). Fades in and out. */
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  /** Pointer or keyboard: decides what Enter means while a button still has focus from a click. */
  const byKeyboard = useRef(false);
  const timers = useRef<number[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setSize((s) => (Math.abs(s.w - r.width) < 0.5 && Math.abs(s.h - r.height) < 0.5 ? s : { w: r.width, h: r.height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const prune = useCallback(() => {
    const now = performance.now();
    setEnts((prev) => {
      const keep = prev.filter((e) => !e.gone || now - (e.goneAt ?? 0) < GONE_MS);
      return keep.length === prev.length ? prev : keep;
    });
  }, []);

  const turnTo = useCallback((ringIndex: number) => {
    const ring = ringRef.current;
    if (lockedRef.current || ring.count < 2) return;
    ring.target = nearestTurn(ring.target, ringIndex, ring.count);
    animate(ring.rot, ring.target, SPIN);
    setFront(mod(ringIndex, ring.count));
  }, []);

  const turnBy = useCallback(
    (dir: -1 | 1) => {
      const ring = ringRef.current;
      turnTo(mod(Math.round(ring.target) + dir, ring.count));
    },
    [turnTo],
  );

  /** Rebuild the whole stage softly (new game, or a decision that failed). */
  const rebuild = useCallback(
    (v: StageView) => {
      const now = performance.now();
      const made = freshStage(v, 260);
      ringRef.current = made.ring;
      setFront(0);
      setEnts((prev) => [...prev.map((e) => dissolve(e, now)), ...made.ents]);
      later(prune, GONE_MS + 80);
      later(() => lock(false), 1100);
    },
    [later, prune],
  );

  // §2.1–2.3: the chosen cloud flies up, the old top row dissolves, the siblings glide up to the flanks.
  const commit = useCallback(
    (chosen: StageEntity) => {
      if (lockedRef.current || !chosen.id || chosen.kind !== "decision") return;
      lock(true);
      inFlight.current = true;
      const now = performance.now();
      setEnts((prev) => {
        const siblings = prev.filter((e) => e.role === "ring" && !e.gone && e.kind === "decision" && e.key !== chosen.key).sort((a, b) => b.weight - a.weight);
        // Each sibling glides to the flank on its own side of the table, so paths never cross the rising cloud.
        const picked = siblings.slice(0, FLANKS);
        const angle = (e: StageEntity) => ringAngle(e.ringIndex, e.ring?.target ?? 0, e.ring?.count ?? 1);
        const across = [...picked].sort((a, b) => Math.sin(angle(a)) - Math.sin(angle(b)));
        const nLeft = Math.ceil(picked.length / 2);
        const slotOf = new Map<string, number>();
        [across.slice(0, nLeft), across.slice(nLeft)].forEach((side, right) => {
          // The one further back on the table takes the upper row.
          [...side].sort((a, b) => Math.cos(angle(a)) - Math.cos(angle(b))).forEach((e, row) => slotOf.set(e.key, row * 2 + right));
        });
        return prev.map((e) => {
          if (e.key === chosen.key) return { ...e, role: "top" as const, moveDelay: 0 };
          const slot = slotOf.get(e.key);
          if (slot !== undefined) return { ...e, role: "flank" as const, slot, slotCount: picked.length, moveDelay: 90 + (slot >> 1) * 70 };
          return dissolve(e, now);
        });
      });
      later(prune, GONE_MS + 80);
      void onDecide(chosen.id).then((outcome) => {
        if (outcome === "ok") {
          // Safety net: the view effect below finishes the transition; if it never ran, rebuild softly.
          later(() => {
            if (!inFlight.current) return;
            inFlight.current = false;
            rebuild(viewRef.current);
          }, 600);
          return;
        }
        if (!inFlight.current) return;
        inFlight.current = false;
        // Nothing snaps back: the stage re-forms from the unchanged view and says what happened.
        rebuild(viewRef.current);
        if (outcome === "failed") {
          const id = performance.now();
          setNotice({ id, text: DECIDE_FAILED });
          later(() => setNotice((n) => (n?.id === id ? null : n)), NOTICE_MS);
        }
      });
    },
    [later, onDecide, prune, rebuild],
  );

  // §2.4: the new step's options condense in the ring; the flanks settle on what the engine says was offered.
  useEffect(() => {
    if (seenNode.current === view.nodeId) return;
    seenNode.current = view.nodeId;
    if (!inFlight.current) {
      lock(true);
      rebuild(view);
      return;
    }
    inFlight.current = false;
    const now = performance.now();
    const want = view.previousOptions.slice(0, FLANKS);
    const made = makeRing(view, 60);
    ringRef.current = made.ring;
    setFront(0);
    setEnts((prev) => {
      // Flanks that the engine confirms stay where they landed; the rest dissolve and missing ones fade in
      // in the free slots.
      const have = new Set<string>();
      const taken = new Set<number>();
      const kept = prev.map((e) => {
        if (e.gone || e.role !== "flank") return e;
        if (!want.some((w) => w.id === e.id) || have.has(e.id!) || taken.has(e.slot)) return dissolve(e, now);
        have.add(e.id!);
        taken.add(e.slot);
        return { ...e, slotCount: Math.max(want.length, e.slot + 1) };
      });
      const count = Math.max(want.length, ...[...taken].map((t) => t + 1));
      const added: StageEntity[] = [];
      for (const w of want) {
        if (have.has(w.id)) continue;
        let slot = 0;
        while (taken.has(slot)) slot++;
        taken.add(slot);
        added.push(makeFlank(w, slot, Math.max(count, slot + 1), 160 + added.length * 60));
      }
      return [...kept.map((e) => (!e.gone && e.role === "flank" ? { ...e, slotCount: Math.max(count, e.slot + 1) } : e)), ...added, ...made.ents];
    });
    later(prune, GONE_MS + 80);
    later(() => lock(false), 620);
  }, [view, later, prune, rebuild]);

  // Keyboard: ← → turn the ring, Enter takes the front option. Enter keeps that meaning after any button was
  // clicked with the pointer (arrow, Data, New game, a panel row): only while typing in a field, on a cloud that
  // has focus (it handles Enter itself), or on a button reached with Tab does Enter belong to that element.
  const frontEntity = ents.find((e) => e.role === "ring" && !e.gone && e.ring === ringRef.current && e.ringIndex === front);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (dataOpen || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const t = ev.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        turnBy(-1);
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        turnBy(1);
      } else if (ev.key === "Enter") {
        // A cloud that has focus and is clickable takes Enter itself (rotate to front, or decide).
        if (ev.defaultPrevented || ev.repeat || t?.closest?.(".cx-ent [role='button']")) return;
        const control = t?.closest?.<HTMLElement>("button, a[href], [role='button'], summary");
        if (control && byKeyboard.current) return;
        ev.preventDefault();
        control?.blur();
        if (!frontEntity) return;
        if (frontEntity.kind === "own") root.current?.querySelector<HTMLInputElement>(".cx-own-input")?.focus();
        else commit(frontEntity);
      }
    };
    // Tab means the user is walking the controls by keyboard; any pointer press means they are not.
    const onTab = (ev: KeyboardEvent) => {
      if (ev.key === "Tab") byKeyboard.current = true;
    };
    const onPointer = () => {
      byKeyboard.current = false;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onTab, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onTab, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [commit, dataOpen, frontEntity, turnBy]);

  // Dev-only: `?play=1` takes the front option shortly after load, so the phase transition can be captured.
  const played = useRef(false);
  useEffect(() => {
    if (played.current || !frontEntity || frontEntity.kind !== "decision") return;
    let on = false;
    try {
      on = new URLSearchParams(window.location.search).has("play");
    } catch {
      /* no location */
    }
    if (!on) return;
    played.current = true;
    later(() => commit(frontEntity), 900);
  }, [commit, frontEntity, later]);

  const activeRing = ringRef.current;
  return (
    <main ref={root} className="cx-stage" data-locked={locked || undefined}>
      <button
        type="button"
        className="cx-quiet cx-newgame"
        disabled={locked}
        onClick={(ev) => {
          if (ev.detail > 0) ev.currentTarget.blur();
          onReset();
        }}
      >
        New game
      </button>

      {ents.map((e) => (
        <StageCloud key={e.key} entity={e} layout={layout} front={e.ring === activeRing && e.role === "ring" && e.ringIndex === front} locked={locked} onPick={turnTo} onCommit={commit} />
      ))}

      <CarouselArrows y={layout.ring.cy + layout.ring.ry * 0.35} disabled={locked || activeRing.count < 2} onTurn={turnBy} />

      <AnimatePresence>
        {notice && (
          <motion.p
            key={notice.id}
            className="cx-notice"
            role="status"
            style={{ top: (layout.topY + layout.topH / 2 + layout.ring.cy - layout.ring.ry) / 2 }}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 0.82, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          >
            {notice.text}
          </motion.p>
        )}
      </AnimatePresence>

      <button
        type="button"
        className="cx-quiet cx-data"
        aria-expanded={dataOpen}
        onClick={(ev) => {
          if (ev.detail > 0) ev.currentTarget.blur();
          onToggleData();
        }}
      >
        Data
      </button>
    </main>
  );
}
