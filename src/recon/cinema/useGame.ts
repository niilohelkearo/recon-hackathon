// Game state of the cinematic UI: the decision tree, the current node and its three-way StageView.
// The tree is kept in localStorage (falls back to memory). `decide` computes off the main thread when it can
// and keeps the previous view until the new one is ready, so the stage can start its transition first.
import { useCallback, useEffect, useRef, useState } from "react";
import { decide, newTree, stageView, type StageView, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";
import type { StepReply, StepRequest } from "./gameWorker";
import { STORAGE_KEY, fingerprint, pack, restore, type Position } from "./persist";

const KEY = STORAGE_KEY;
/** The new view never lands earlier than this after the click: the old ring needs the time to clear. */
const MIN_STEP_MS = 460;
const WORKER_TIMEOUT_MS = 1800;

/** Only a save of this build and this scenario content is resumed (see persist.ts). */
const FP = fingerprint(sc);

interface GameState extends Position {
  view: StageView;
}

/** ok: the new view is in place. failed: the engine refused the decision. superseded: a new game started meanwhile. */
export type StepOutcome = "ok" | "failed" | "superseded";

export interface Game {
  view: StageView;
  /** A decision is being computed. */
  pending: boolean;
  /** Take a decision from the current node. The previous view stays until the new one is in place. */
  decide: (decisionId: string) => Promise<StepOutcome>;
  /** Start over from an empty tree. */
  reset: () => void;
}

/** Dev-only: `?auto=fi_branch,hire_cm` takes those decisions before the first paint (screenshots). */
function autoIds(): string[] {
  try {
    return (new URLSearchParams(window.location.search).get("auto") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function load(): GameState | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
  return restore(raw, FP, sc.id, (p) => stageView(sc, p.tree, p.nodeId));
}

/** Written a moment after the view lands, so serialising the tree never competes with the transition. */
let saveTimer = 0;
function save(p: Position): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      window.localStorage.setItem(KEY, pack(FP, p));
    } catch {
      /* storage full or blocked: the game lives in memory */
    }
  }, 900);
}

function fresh(): GameState {
  const tree = newTree(sc, "demo");
  return { tree, nodeId: tree.rootId, view: stageView(sc, tree, tree.rootId) };
}

function initial(): { state: GameState; persist: boolean } {
  const auto = autoIds();
  if (auto.length) {
    let { tree, nodeId } = fresh();
    for (const id of auto) {
      try {
        const r = decide(sc, tree, nodeId, id);
        tree = r.tree;
        nodeId = r.id;
      } catch {
        break;
      }
    }
    return { state: { tree, nodeId, view: stageView(sc, tree, nodeId) }, persist: false };
  }
  // A reload resumes the game, but only a save this build can still play (fingerprint, node, options).
  return { state: load() ?? fresh(), persist: true };
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function stepOnMain(p: Position, decisionId: string): GameState {
  const r = decide(sc, p.tree, p.nodeId, decisionId);
  return { tree: r.tree, nodeId: r.id, view: stageView(sc, r.tree, r.id) };
}

export function useGame(): Game {
  const [boot] = useState(initial);
  const [state, setState] = useState<GameState>(boot.state);
  const [pending, setPending] = useState(false);
  const live = useRef(state);
  live.current = state;
  const busy = useRef(false);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  /** Bumped by reset: a step that was computed for an older game is dropped. */
  const epoch = useRef(0);

  useEffect(() => {
    try {
      worker.current = new Worker(new URL("./gameWorker.ts", import.meta.url), { type: "module" });
      worker.current.addEventListener("error", () => {
        worker.current?.terminate();
        worker.current = null;
      });
    } catch {
      worker.current = null;
    }
    return () => {
      worker.current?.terminate();
      worker.current = null;
    };
  }, []);

  const compute = useCallback((p: Position, decisionId: string): Promise<GameState> => {
    return new Promise<GameState>((resolve, reject) => {
      // Fallback: give the transition one frame to start, then block briefly before most of the motion happens.
      const onMain = () =>
        window.setTimeout(() => {
          try {
            resolve(stepOnMain(p, decisionId));
          } catch (err) {
            reject(err);
          }
        }, 34);
      const w = worker.current;
      if (!w) return void onMain();
      const n = ++seq.current;
      let done = false;
      const finish = () => {
        done = true;
        window.clearTimeout(timer);
        w.removeEventListener("message", onMessage);
        w.removeEventListener("error", onError);
      };
      const onMessage = (ev: MessageEvent<StepReply>) => {
        if (done || ev.data.n !== n) return;
        finish();
        if (ev.data.ok) resolve({ tree: ev.data.tree, nodeId: ev.data.nodeId, view: ev.data.view });
        else reject(new Error(ev.data.error));
      };
      const onError = () => {
        if (done) return;
        finish();
        onMain();
      };
      const timer = window.setTimeout(onError, WORKER_TIMEOUT_MS);
      w.addEventListener("message", onMessage);
      w.addEventListener("error", onError);
      try {
        w.postMessage({ n, tree: p.tree, nodeId: p.nodeId, decisionId } satisfies StepRequest);
      } catch {
        onError();
      }
    });
  }, []);

  const take = useCallback(
    async (decisionId: string): Promise<StepOutcome> => {
      if (busy.current) return "superseded";
      busy.current = true;
      setPending(true);
      const from = live.current;
      const game = epoch.current;
      try {
        const [next] = await Promise.all([compute({ tree: from.tree, nodeId: from.nodeId }, decisionId), sleep(MIN_STEP_MS)]);
        if (game !== epoch.current) return "superseded";
        setState(next);
        if (boot.persist) save({ tree: next.tree, nodeId: next.nodeId });
        return "ok";
      } catch (err) {
        console.warn("[recon] decision failed", err);
        return game !== epoch.current ? "superseded" : "failed";
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [boot.persist, compute],
  );

  const reset = useCallback(() => {
    epoch.current += 1;
    const next = fresh();
    if (boot.persist) save({ tree: next.tree, nodeId: next.nodeId });
    setState(next);
  }, [boot.persist]);

  return { view: state.view, pending, decide: take, reset };
}
