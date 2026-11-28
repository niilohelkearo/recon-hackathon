// App state shapes. The whole game lives client-side (PROMPT §3: stateless API).
import type {
  Assumption,
  Briefing,
  EntryDecision,
  EntryOptions,
  FutureWorld,
  GameContext,
  GameContextRef,
  GameTree,
  Move,
  Phase,
  RoundResult,
} from "../../engine/types";
import type { NewGameResult, ParseMoveResult } from "../api/types";

/** Hash-routed screens (no path routing: the app must work from a static file). */
export type Screen = "start" | "briefing" | "entry" | "war-room" | "compare";
export const SCREENS: Screen[] = ["start", "briefing", "entry", "war-room", "compare"];

export type EntryDecisionId = EntryDecision["id"];

/** A custom free-text answer once the Strategy Analyst has interpreted it. */
export interface ParsedCustom extends ParseMoveResult {
  /** The text that was parsed (to detect stale interpretations). */
  text: string;
}

/** The player's in-progress answers on Entry setup. */
export interface EntryDraft {
  selections: Partial<Record<EntryDecisionId, string[]>>;
  custom: Partial<Record<EntryDecisionId, string>>;
  parsed: Partial<Record<EntryDecisionId, ParsedCustom>>;
  /** City ids from the country pack for the footprint decision. */
  cities: string[];
  /** Editable defaults; null until the entry options have loaded. */
  defaults: Assumption[] | null;
}

export interface GameSession {
  contextRef: GameContextRef;
  /** Resolved packs behind the game (Briefing inspector, labels, currency). */
  context: GameContext;
  /** The branching tree of world states. Nodes are immutable once created. */
  tree: GameTree;
  briefing: Briefing;
  entryOptions: EntryOptions | null;
  entryDraft: EntryDraft;
  /**
   * The move the war room should run next from `tree.currentId`.
   * Set by "Commit entry move"; later tasks set it from the decision board.
   */
  pendingMove: Move | null;
}

/**
 * A round in progress in the war room: the committed move has been run and its future
 * worlds are on the table. Memory only (not persisted): after a reload the pending move
 * is simply run again, which gives the same result.
 */
export interface RoundSession {
  /** The decision point (tree node) the round was run from. */
  nodeId: string;
  move: Move;
  /** The first run: agent trace, mechanisms, trajectory statistics, reaction tree. */
  result: RoundResult;
  /** Every world on the table: the first selection plus any from "Generate more futures". */
  worlds: FutureWorld[];
  /** How many times more futures were generated. */
  resamples: number;
  /** World id → the resample it came from (0 = first selection). */
  sampleOf: Record<string, number>;
}

export interface AppState {
  screen: Screen;
  game: GameSession | null;
  /** War room only; memory only. */
  round?: RoundSession | null;
  /** The Atenos step the war room is showing; the shell's step rail follows it. Memory only. */
  loopStep?: Phase | null;
}

export type Action =
  | { type: "game/started"; contextRef: GameContextRef; result: NewGameResult }
  | { type: "game/reset" }
  | { type: "screen/set"; screen: Screen }
  | { type: "entry/options-loaded"; options: EntryOptions }
  | { type: "entry/select"; decisionId: EntryDecisionId; optionId: string; multi: boolean }
  | { type: "entry/custom"; decisionId: EntryDecisionId; text: string }
  | { type: "entry/parsed"; decisionId: EntryDecisionId; parsed: ParsedCustom | null }
  | { type: "entry/cities"; cities: string[] }
  | { type: "entry/default-edit"; id: string; patch: { text?: string; value?: Assumption["value"] } }
  | { type: "entry/default-reset"; id: string }
  | { type: "entry/committed"; move: Move }
  /** For the war room / compare tasks: replace the tree after a round or a branch. */
  | { type: "tree/set"; tree: GameTree }
  /** Jump to any node (back-navigation and branching). */
  | { type: "tree/goto"; nodeId: string }
  | { type: "move/pending"; move: Move | null }
  /** War room: the committed move has run; its worlds are on the table (null = abandon the round). */
  | { type: "round/set"; round: RoundSession | null }
  /** War room: "Generate more futures" added worlds to the round. */
  | { type: "round/more"; worlds: FutureWorld[] }
  /** War room: a world was chosen. The tree has the new node; the round and the pending move are done. */
  | { type: "round/chosen"; tree: GameTree }
  /** War room: jump to a node and abandon any round in progress (back-navigation and branching). */
  | { type: "tree/jump"; nodeId: string }
  | { type: "loop/step"; step: Phase | null };

export const emptyEntryDraft = (): EntryDraft => ({ selections: {}, custom: {}, parsed: {}, cities: [], defaults: null });
