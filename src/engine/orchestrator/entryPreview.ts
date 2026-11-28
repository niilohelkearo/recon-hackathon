// Year-1 preview on Entry setup (PROMPT §12 screen 3) and the player-move application helper
// shared with chooseWorld.
//
// previewEntry = normalizeEntryMove → applyMove, then 4 × (advanceQuarter →
// expireTemporaryEffects → runScheduledActions). No actor reactions, no surprises.
import type { Assumption, Effect, GameContext, Move, WorldEvent, WorldState } from "../types";
import { applyEffects, expireTemporaryEffects } from "../world/effects";
import { applyMove, checkFeasibility, moveEventId, runScheduledActions, type ApplyMoveResult } from "../model/levers";
import { advanceQuarter } from "../model/stateModel";
import { normalizeEntryMove, type NormalizedEntryMove } from "./entryOptions";

/** One quarter of the year-1 preview. Money in the game currency. */
export interface EntryPreviewQuarter {
  quarterLabel: string;
  storesOpen: number;
  /** Stores that opened at the start of this quarter. */
  storesOpening: number;
  /** capexThisQ + acquisition outflow. */
  capex: number;
  revenue: number;
  ebit: number;
  /** Cash at the end of the quarter. */
  cashEnd: number;
}

/** Same shape as the UI's `EntryPreview` (src/app/api/types.ts) + the normalised move. */
export interface EntryPreview {
  quarters: EntryPreviewQuarter[];
  totals: {
    capexYear1: number;
    capexEnvelope?: number;
    /** state.company.kpis.cash before the move (never the envelope). */
    cashStart: number;
    cashEndYear1: number;
    cashLow: number;
    storesEndYear1: number;
    revenueYear1: number;
    ebitYear1: number;
    peakHomeMarketStrain: number;
  };
  warnings: string[];
  assumptions: Assumption[];
  /** The move as the state model executes it (directives resolved). */
  normalizedMove: Move;
  notes: string[];
}

export const PREVIEW_QUARTERS = 4;

/**
 * State the move is applied to: the move's assumptions (edited entry defaults, option facts)
 * replace same-id assumptions on the company, and an entry mode chosen in the same move is set
 * first, so store capex and lead times of that move use the NEW mode (levers.ts plans every
 * action against the pre-move state). Never mutates `state`.
 */
export function prepareMoveState(state: WorldState, move: Move, ctx: GameContext): WorldState {
  let s = structuredClone(state);
  if (move.assumptions?.length) {
    for (const a of move.assumptions) {
      const i = s.company.assumptions.findIndex((x) => x.id === a.id);
      if (i >= 0) s.company.assumptions[i] = structuredClone(a);
      else s.company.assumptions.push(structuredClone(a));
    }
  }
  const modeAction = move.actions.find((a) => a.lever === "partnership" && a.action === "set_entry_mode" && a.timing === "now");
  const modeId = modeAction ? String(modeAction.params.entryMode ?? modeAction.params.mode ?? modeAction.params.id ?? "") : "";
  const hasOthers = move.actions.some((a) => a !== modeAction && a.lever !== "none");
  if (modeId && hasOthers && modeId !== s.company.strategy.entryMode && ctx.industry.entryModes.some((m) => m.id === modeId)) {
    const effect: Effect = { path: "company.strategy.entryMode", op: "set", value: modeId, reason: "Entry mode chosen with this move", source: "player" };
    s = applyEffects(s, [effect], ctx, {
      source: "player",
      round: s.meta.round,
      eventId: `${moveEventId(s.meta.round, move.id)}-mode`,
      title: `${move.title}: entry mode`,
      visibility: "public",
    }).state;
  }
  return s;
}

export interface PlayerMoveResult extends ApplyMoveResult {
  normalized: NormalizedEntryMove;
}

/** normalizeEntryMove → prepareMoveState → applyMove with the real applyEffects. */
export function applyPlayerMove(state: WorldState, move: Move, ctx: GameContext): PlayerMoveResult {
  const normalized = normalizeEntryMove(state, move, ctx);
  const prepared = prepareMoveState(state, normalized.move, ctx);
  const r = applyMove(prepared, normalized.move, ctx, { applyEffects });
  return { ...r, warnings: [...normalized.warnings, ...r.warnings], normalized };
}

/** Closes one quarter in the binding order: advanceQuarter → expireTemporaryEffects → runScheduledActions. */
export function closeQuarter(state: WorldState, ctx: GameContext): { state: WorldState; events: WorldEvent[]; warnings: string[] } {
  const advanced = expireTemporaryEffects(advanceQuarter(state, ctx));
  const r = runScheduledActions(advanced, ctx, { applyEffects });
  return { state: r.state, events: r.events, warnings: r.warnings };
}

function fmtMoney(n: number, currency: string): string {
  const abs = Math.abs(n);
  const s = abs >= 1e6 ? `${Math.round((n / 1e6) * 10) / 10}M` : abs >= 1e3 ? `${Math.round(n / 1e3)}k` : `${Math.round(n)}`;
  return `${s} ${currency}`;
}

/** Year-1 quarterly preview of a move without reactions (see file header). Pure. */
export function previewEntry(state: WorldState, move: Move, ctx: GameContext): EntryPreview {
  const cur = ctx.industry.currency;
  const normalized = normalizeEntryMove(state, move, ctx);
  const prepared = prepareMoveState(state, normalized.move, ctx);
  const feas = checkFeasibility(prepared, normalized.move, ctx, { applyEffects });
  const applied = applyMove(prepared, normalized.move, ctx, { applyEffects });

  const warnings: string[] = [...normalized.warnings, ...feas.warnings, ...applied.warnings];
  const quarters: EntryPreviewQuarter[] = [];
  let s = applied.state;
  let prevOpen = state.company.kpis.storesOpen;
  let peak = s.company.kpis.homeMarketStrain;
  for (let q = 0; q < PREVIEW_QUARTERS; q++) {
    const k = s.company.kpis;
    peak = Math.max(peak, k.homeMarketStrain);
    const row: Omit<EntryPreviewQuarter, "cashEnd"> = {
      quarterLabel: s.meta.quarterLabel,
      storesOpen: k.storesOpen,
      storesOpening: Math.max(0, k.storesOpen - prevOpen),
      capex: k.capexThisQ + s.company.operating.acquisitionsQ,
      revenue: k.revenueQ,
      ebit: k.ebitQ,
    };
    prevOpen = k.storesOpen;
    const closed = closeQuarter(s, ctx);
    warnings.push(...closed.warnings);
    s = closed.state;
    quarters.push({ ...row, cashEnd: s.company.kpis.cash });
  }

  const cashStart = state.company.kpis.cash;
  const capexYear1 = quarters.reduce((x, q) => x + q.capex, 0);
  const cashLow = Math.min(...quarters.map((q) => q.cashEnd));
  const envelope = normalized.capexEnvelope;
  if (envelope !== undefined && capexYear1 > envelope) {
    warnings.push(`Year-1 capex of ${fmtMoney(capexYear1, cur)} exceeds the ${fmtMoney(envelope, cur)} envelope by ${fmtMoney(capexYear1 - envelope, cur)}.`);
  }
  if (cashLow < 0) warnings.push(`Entry cash turns negative (low point ${fmtMoney(cashLow, cur)}); assumes extra financing is secured.`);
  const storesEnd = quarters[quarters.length - 1].storesOpen;
  const notOpen = s.company.kpis.storesOpen - storesEnd + s.company.pipeline.reduce((x, e) => x + e.stores, 0);
  if (notOpen > 0) warnings.push(`${notOpen} decided store(s) do not open within year 1 at this pace and lead time.`);
  if (peak > 1) warnings.push(`Home-market strain peaks at ${peak.toFixed(2)} (> 1): the home market slips.`);

  const seen = new Set<string>();
  const assumptions = [
    ...normalized.assumptions,
    ...feas.requiredAssumptions,
    ...applied.requiredAssumptions,
    {
      id: "as-preview-no-reactions",
      text: "No competitor, landlord, supplier or customer reactions and no surprises are included; they arrive with round 1.",
      confidence: "assumption" as const,
      provenance: "assumption" as const,
      owner: "model",
    },
  ].filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));

  return {
    quarters,
    totals: {
      capexYear1,
      ...(envelope !== undefined ? { capexEnvelope: envelope } : {}),
      cashStart,
      cashEndYear1: quarters[quarters.length - 1].cashEnd,
      cashLow,
      storesEndYear1: storesEnd,
      revenueYear1: quarters.reduce((x, q) => x + q.revenue, 0),
      ebitYear1: quarters.reduce((x, q) => x + q.ebit, 0),
      peakHomeMarketStrain: peak,
    },
    warnings: [...new Set(warnings)],
    assumptions,
    normalizedMove: normalized.move,
    notes: normalized.notes,
  };
}
