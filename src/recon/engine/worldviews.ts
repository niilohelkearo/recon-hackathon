// Background world views (PROMPT_UI_CINEMATIC §3B): macro, labour market, regulatory and operating-environment
// scenarios. They are never chosen by the user. The engine measures how many simulated runs of a step look like
// each view and links each view to the threats it makes more likely. Generic: the views are scenario data.
import { checkAll } from "./state";
import type { Scenario, WorldState, WorldViewDef } from "./types";
import type { WorldView } from "./stageTypes";

export interface SampleRun {
  state: WorldState;
  keys: ReadonlySet<string>;
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/** How well one simulated run fits a world view (0..1). */
export function worldViewFit(def: WorldViewDef, run: SampleRun): number {
  if (def.score) return clamp01(def.score(run.state, run.keys));
  if (def.anyKey?.some((k) => run.keys.has(k))) return 1;
  if (def.when?.length && checkAll(run.state, def.when)) return 1;
  return 0;
}

/** Share of the runs consistent with each world view (mean fit). With no runs, the fit of the current state. */
export function worldViewShares(sc: Scenario, runs: SampleRun[], fallback: WorldState): { def: WorldViewDef; share: number }[] {
  const sample = runs.length ? runs : [{ state: fallback, keys: new Set<string>() }];
  return (sc.worldViews ?? []).map((def) => ({ def, share: sample.reduce((a, r) => a + worldViewFit(def, r), 0) / sample.length }));
}

/** What a threat looks like to the `raises` matcher. */
export interface ThreatRef {
  key: string;
  actorId?: string;
  topics: string[];
}

/** Does a world view raise this threat? Matches an occurrence key, an actor or a topic. */
export function raisesThreat(def: WorldViewDef, t: ThreatRef): boolean {
  return def.raises.some((r) => {
    if (r === t.key) return true;
    if (r.startsWith("actor:")) return t.actorId === r.slice(6);
    if (r.startsWith("topic:")) return t.topics.includes(r.slice(6));
    return false;
  });
}

/** Build the panel world views and the threat ↔ world view links (both directions). */
export function linkWorldViews(shares: { def: WorldViewDef; share: number }[], threats: ThreatRef[]): { views: WorldView[]; byThreat: Record<string, string[]> } {
  const byThreat: Record<string, string[]> = {};
  const views: WorldView[] = shares.map(({ def, share }) => {
    const raises = threats.filter((t) => raisesThreat(def, t)).map((t) => t.key);
    for (const k of raises) (byThreat[k] ??= []).push(def.id);
    return { id: def.id, kind: def.kind, title: def.title, summary: def.summary, share: Math.round(clamp01(share) * 1000) / 1000, basis: "model", raises, signal: def.signal };
  });
  return { views, byThreat };
}
