// Saved-game format of the cinematic UI. Pure (no DOM, no engine calls): the restore rules are unit-tested.
// A saved tree is only resumed when it was written by the same build for the same scenario content, still
// points at an existing node, and yields a view the user can act on. Anything else starts a new game.
import type { StageView, Tree } from "../engine";

/** Bump when the engine, the scenario content or the StageView meaning changes in a way old trees can't survive. */
export const BUILD = "cinema-2";
/** localStorage key of the saved game (also cleared by the Stage error boundary). */
export const STORAGE_KEY = "recon.cinema.tree.v1";

export interface ScenarioLike {
  id: string;
  decisions: { id: string }[];
}

export interface Position {
  tree: Tree;
  nodeId: string;
}

export interface Saved extends Position {
  v: 1;
  fp: string;
}

/** FNV-1a, 32 bit, as 8 hex digits. Enough to notice that the decision list changed. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Build constant + scenario id + hash of its decision ids, in order. */
export function fingerprint(sc: ScenarioLike, build: string = BUILD): string {
  return `${build}|${sc.id}|${hash(sc.decisions.map((d) => d.id).join(","))}`;
}

export function pack(fp: string, p: Position): string {
  return JSON.stringify({ v: 1, fp, tree: p.tree, nodeId: p.nodeId } satisfies Saved);
}

/** Parse a saved game. Null for anything that is not a save of exactly this fingerprint. */
export function unpack(raw: string | null | undefined, fp: string, scenarioId: string): Position | null {
  if (!raw) return null;
  let s: Partial<Saved> | null;
  try {
    s = JSON.parse(raw) as Partial<Saved> | null;
  } catch {
    return null;
  }
  if (!s || typeof s !== "object" || s.v !== 1 || s.fp !== fp) return null;
  const { tree, nodeId } = s;
  if (!tree || typeof tree !== "object" || typeof nodeId !== "string") return null;
  if (tree.scenarioId !== scenarioId || !tree.nodes || typeof tree.nodes !== "object" || !tree.nodes[nodeId] || !tree.nodes[tree.rootId]) return null;
  return { tree, nodeId };
}

/** A view the user can go on from: it belongs to the node and offers at least one decision. */
export function usable(view: StageView | null | undefined, nodeId: string): view is StageView {
  return !!view && view.nodeId === nodeId && Array.isArray(view.decisions) && view.decisions.length > 0;
}

/** Full restore: parse, check the fingerprint, compute the view, reject a dead end. Never throws. */
export function restore(raw: string | null | undefined, fp: string, scenarioId: string, viewOf: (p: Position) => StageView): (Position & { view: StageView }) | null {
  const p = unpack(raw, fp, scenarioId);
  if (!p) return null;
  try {
    const view = viewOf(p);
    return usable(view, p.nodeId) ? { ...p, view } : null;
  } catch {
    return null;
  }
}
