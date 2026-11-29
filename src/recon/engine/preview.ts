// Decision preview: who is affected and how, computed from the decision's effects and each actor's incentives.
import { applyEffects, bindScenario, clone, utilityDelta } from "./state";
import { feasibility } from "./step";
import type { Scenario, WorldState } from "./types";

export interface Preview {
  id: string;
  blockedBy: string[];
  affected: { actorId: string; name: string; group: "internal" | "external"; delta: number; via: string[] }[];
  lands: { label: string; delay: number }[];
}

export function previewDecision(sc: Scenario, s: WorldState, id: string): Preview {
  bindScenario(sc);
  const d = sc.decisions.find((x) => x.id === id)!;
  const after = clone(s);
  applyEffects(after, d.effects, "mid", d.id, true);
  sc.model(after);
  const label = (v: string) => sc.vars.find((x) => x.id === v)?.label.toLowerCase() ?? v;
  const affected = sc.actors
    .filter((a) => s.actors[a.id]?.active || after.actors[a.id]?.active)
    .map((a) => {
      const u = utilityDelta(s, after, a.id);
      return { actorId: a.id, name: a.name, group: a.group, delta: u.total, via: Object.entries(u.by).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 2).map(([k]) => label(k)) };
    })
    .filter((x) => Math.abs(x.delta) >= 0.25 || (!s.actors[x.actorId]?.active && after.actors[x.actorId]?.active))
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  const lands = d.effects.filter((e) => (e.delay ?? 0) > 0 && e.note).map((e) => ({ label: e.note!, delay: e.delay! }));
  return { id, blockedBy: feasibility(sc, s, d), affected, lands };
}
