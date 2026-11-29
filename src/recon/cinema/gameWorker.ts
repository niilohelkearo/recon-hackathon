// Runs the CPU-heavy step (decide + stageView) off the main thread so the phase transition never drops a frame.
// useGame falls back to the main thread when a worker is not available.
import { decide, stageView, type StageView, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";

export interface StepRequest {
  n: number;
  tree: Tree;
  nodeId: string;
  decisionId: string;
}

export type StepReply = { n: number; ok: true; tree: Tree; nodeId: string; view: StageView } | { n: number; ok: false; error: string };

const post = (m: StepReply) => (self as unknown as { postMessage(m: unknown): void }).postMessage(m);

self.addEventListener("message", (ev: MessageEvent<StepRequest>) => {
  const { n, tree, nodeId, decisionId } = ev.data;
  try {
    const r = decide(sc, tree, nodeId, decisionId);
    post({ n, ok: true, tree: r.tree, nodeId: r.id, view: stageView(sc, r.tree, r.id) });
  } catch (err) {
    post({ n, ok: false, error: String(err) });
  }
});
