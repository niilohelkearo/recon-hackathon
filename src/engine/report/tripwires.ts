// Tripwires = "signals to watch" (PROMPT §2 Phase 3, §4.6; U5 `signals`).
//
// generateTripwires: deterministic signals from the packs and the current world (market leader's
// prices, market price level, entry cash, home-market strain, the leader turning aggressive,
// regulatory flags the packs know about) plus the thresholds of the round's mechanisms (U4),
// with the Critical Risk world's mechanisms first. Every generated tripwire carries a machine
// `condition`, so its status is evaluated by code, never guessed by an agent.
//
// updateTripwireStatus: "tripped" when the condition holds; "warning" when a numeric threshold
// is within WARNING_BAND of being crossed, or a tripped signal has just cleared; else "ok".
// Tripwires without a condition (e.g. written by the Scribe) keep their status.
import type { ConditionExpr, FutureWorld, GameContext, Mechanism, RegulationItem, Tripwire, WorldState } from "../types";
import { evaluateCondition } from "../world/conditions";
import { getAtPath, hasOwnKey } from "../world/paths";

/** Relative distance to a numeric threshold that counts as "warning". */
export const WARNING_BAND = 0.1;
/** Cash tripwire: below this share of the entry budget / capex envelope. */
export const CASH_FLOOR_SHARE = 0.25;
/** Leader price / market price level tripwires: a drop of more than this share. */
export const PRICE_DROP_SHARE = 0.05;
/** Upper bound of tripwires kept on a state. */
export const MAX_TRIPWIRES = 14;
/** Mechanism-derived tripwires added per call. */
export const MAX_MECHANISM_TRIPWIRES = 4;

export interface TripwireOptions {
  /** Worlds of the round (the Critical Risk world's mechanisms come first). */
  worlds?: readonly FutureWorld[];
  mechanisms?: readonly Mechanism[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function fmtMoney(n: number, currency: string): string {
  const abs = Math.abs(n);
  const s = abs >= 1e6 ? `${r2(n / 1e6)}M` : abs >= 1e3 ? `${Math.round(n / 1e3)}k` : `${Math.round(n)}`;
  return `${s} ${currency}`;
}

function sourceOf(ctx: GameContext, kinds: string[], fallback: string): string {
  for (const k of kinds) {
    const s = ctx.country.trustedSources.find((x) => x.kind === k);
    if (s) return `${fallback} (${s.name})`;
  }
  return fallback;
}

/** The competitor with the largest current market share (from the state, not the pack). */
export function marketLeaderId(state: WorldState, ctx: GameContext): string | undefined {
  const ids = ctx.industry.competitors.map((c) => c.id).filter((id) => hasOwnKey(state.actors, id));
  return [...ids].sort((a, b) => (state.market.shares[b] ?? 0) - (state.market.shares[a] ?? 0))[0];
}

/** Budget the cash tripwire is measured against: capex envelope > entry budget assumption > cash. */
function budgetBase(state: WorldState): number {
  const find = (id: string) => state.company.assumptions.find((a) => a.id === id && typeof a.value === "number")?.value as number | undefined;
  return find("as-entry-capexEnvelope") ?? find("as-entryBudget") ?? Math.max(0, state.company.kpis.cash);
}

const REVISIT_BY_AREA: Record<RegulationItem["area"], string> = {
  permits: "Initial footprint & locations",
  consumer_protection: "Positioning & pricing",
  language: "Channel mix",
  competition: "Entry mode",
  labour: "Staffing defaults",
  tax: "Budget & pace",
  environment: "Initial footprint & locations",
  product: "Assortment defaults",
  other: "Entry mode",
};

/** KPI key or dotted path → a world-state path holding a number (undefined if none). */
export function metricPath(metric: string, state: WorldState): string | undefined {
  if (hasOwnKey(state.company.kpis, metric)) return `company.kpis.${metric}`;
  const v = getAtPath(state, metric);
  return typeof v === "number" ? metric : undefined;
}

function slug(s: string): string {
  return s.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

/** Deterministic tripwires for `state` (see file header). Pure. */
export function generateTripwires(state: WorldState, ctx: GameContext, opts: TripwireOptions = {}): Tripwire[] {
  const out: Tripwire[] = [];
  const cur = ctx.industry.currency;
  const leaderId = marketLeaderId(state, ctx);

  if (leaderId) {
    const leader = state.actors[leaderId];
    const pi = leader.kpis.priceIndex;
    if (typeof pi === "number") {
      const threshold = r2(pi * (1 - PRICE_DROP_SHARE));
      out.push({
        id: "tw-leader-price",
        signal: `${leader.name} price index on a comparable basket`,
        source: sourceOf(ctx, ["media", "research"], "Monthly store and web price checks"),
        threshold: `below ${threshold} (now ${r2(pi)})`,
        frequency: "monthly",
        revisitDecision: "Positioning & pricing",
        status: "ok",
        condition: { path: `actors.${leaderId}.kpis.priceIndex`, op: "<", value: threshold },
      });
    }
    out.push({
      id: "tw-leader-posture",
      signal: `${leader.name} turns aggressive (price campaigns, openings next to ours)`,
      source: sourceOf(ctx, ["media", "registry"], "Competitor announcements, permits and press"),
      threshold: "posture = aggressive",
      frequency: "monthly",
      revisitDecision: "Initial footprint & locations",
      status: "ok",
      condition: { path: `actors.${leaderId}.posture`, op: "==", value: "aggressive" },
    });
  }

  const pl = state.market.priceLevelIndex;
  const plThreshold = r2(pl * (1 - PRICE_DROP_SHARE));
  out.push({
    id: "tw-market-price-level",
    signal: "Market price level (price war forming)",
    source: sourceOf(ctx, ["statistics"], "Consumer price statistics for the category"),
    threshold: `below ${plThreshold} (now ${r2(pl)})`,
    frequency: "monthly",
    revisitDecision: "Positioning & pricing",
    status: "ok",
    condition: { path: "market.priceLevelIndex", op: "<", value: plThreshold },
  });

  const floor = Math.round(budgetBase(state) * CASH_FLOOR_SHARE);
  out.push({
    id: "tw-cash",
    signal: "Entry cash remaining",
    source: "Management accounts",
    threshold: `below ${fmtMoney(floor, cur)} (${Math.round(CASH_FLOOR_SHARE * 100)}% of the entry budget)`,
    frequency: "monthly",
    revisitDecision: "Budget & pace",
    status: "ok",
    condition: { path: "company.kpis.cash", op: "<", value: floor },
  });

  out.push({
    id: "tw-home-strain",
    signal: "Home-market strain (capital and management bandwidth)",
    source: "Home-market rollout reporting and capex tracking",
    threshold: "above 1.0 (the home market slips)",
    frequency: "quarterly",
    revisitDecision: "Budget & pace",
    status: "ok",
    condition: { path: "company.kpis.homeMarketStrain", op: ">", value: 1 },
  });

  const seenFlags = new Set<string>();
  for (const item of [...ctx.country.regulation, ...ctx.industry.regulation]) {
    if (!item.flag || seenFlags.has(item.flag)) continue;
    seenFlags.add(item.flag);
    out.push({
      id: `tw-reg-${slug(item.flag)}`,
      signal: item.title,
      source: sourceOf(ctx, ["regulator", "registry"], "Regulator announcements and legislative drafts"),
      threshold: `regulatory flag "${item.flag}" raised`,
      frequency: "monthly",
      revisitDecision: REVISIT_BY_AREA[item.area],
      status: "ok",
      condition: { path: "environment.regulatory.flags", op: "contains", value: item.flag },
    });
    if (seenFlags.size >= 3) break;
  }

  out.push(...mechanismTripwires(state, opts));
  return out;
}

/** Tripwires from mechanism thresholds (U4 tipping points); Critical Risk world's mechanisms first. */
export function mechanismTripwires(state: WorldState, opts: TripwireOptions = {}): Tripwire[] {
  const mechanisms = opts.mechanisms ?? [];
  if (mechanisms.length === 0) return [];
  const critical = new Set((opts.worlds ?? []).filter((w) => w.isCriticalRisk || w.kind === "critical_risk").flatMap((w) => w.mechanismIds));
  const ordered = [...mechanisms].sort((a, b) => Number(critical.has(b.id)) - Number(critical.has(a.id)) || b.frequency - a.frequency);
  const out: Tripwire[] = [];
  for (const m of ordered) {
    for (const th of m.thresholds ?? []) {
      if (out.length >= MAX_MECHANISM_TRIPWIRES) return out;
      const path = metricPath(th.metric, state);
      const condition: ConditionExpr | undefined = path ? { path, op: th.direction === "above" ? ">" : "<", value: th.value } : undefined;
      out.push({
        id: `tw-mech-${slug(m.id)}-${slug(th.metric)}`,
        signal: `${m.title}: ${th.metric}`,
        source: "Simulation mechanism; monitor the matching real-world indicator",
        threshold: `${th.direction} ${th.value}${th.description ? ` (${th.description})` : ""}`,
        frequency: "quarterly",
        revisitDecision: critical.has(m.id) ? "Critical Risk contingency plan" : "Next decision board",
        status: "ok",
        ...(condition ? { condition } : {}),
      });
    }
  }
  return out;
}

/**
 * Adds `incoming` tripwires whose id is not on `existing` (existing thresholds never drift).
 * Tripwires in `overrides` (e.g. the Scribe's list) replace text/status of conditionless entries
 * and add new ones; code-generated (conditioned) entries keep their definition.
 */
export function mergeTripwires(existing: readonly Tripwire[], incoming: readonly Tripwire[], overrides: readonly Tripwire[] = []): Tripwire[] {
  const out = existing.map((t) => structuredClone(t));
  const byId = new Map(out.map((t, i) => [t.id, i]));
  for (const t of incoming) {
    if (byId.has(t.id)) continue;
    byId.set(t.id, out.length);
    out.push(structuredClone(t));
  }
  for (const t of overrides) {
    const i = byId.get(t.id);
    if (i === undefined) {
      byId.set(t.id, out.length);
      out.push(structuredClone(t));
    } else if (!out[i].condition) {
      out[i] = structuredClone(t);
    }
  }
  return out.slice(0, MAX_TRIPWIRES);
}

function nearThreshold(expr: ConditionExpr, state: WorldState): boolean {
  if (!("op" in expr) || expr.measure === "delta" || expr.measure === "deltaPct") return false;
  if (typeof expr.value !== "number") return false;
  const v = getAtPath(state, expr.path);
  if (typeof v !== "number") return false;
  const band = Math.max(Math.abs(expr.value) * WARNING_BAND, 1e-9);
  if (expr.op === "<" || expr.op === "<=") return v >= expr.value && v - expr.value <= band;
  if (expr.op === ">" || expr.op === ">=") return v <= expr.value && expr.value - v <= band;
  return false;
}

/** Re-evaluates every conditioned tripwire on `state` (prev enables delta conditions). Pure. */
export function updateTripwireStatus(tripwires: readonly Tripwire[], state: WorldState, prev?: WorldState): Tripwire[] {
  return tripwires.map((t) => {
    if (!t.condition) return structuredClone(t);
    let hit: boolean;
    try {
      hit = evaluateCondition(t.condition, state, prev);
    } catch {
      return structuredClone(t);
    }
    const status: Tripwire["status"] = hit ? "tripped" : t.status === "tripped" || nearThreshold(t.condition, state) ? "warning" : "ok";
    return { ...structuredClone(t), status };
  });
}
