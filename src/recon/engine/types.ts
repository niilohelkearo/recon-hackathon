// ReCon core types (PROMPT_NIGHT_FINAL). The engine is company-agnostic: everything concrete is scenario data.
import type { Friction, Stakeholder } from "./stageTypes";

/** Where a likelihood or a number comes from. Always shown next to it in the UI. */
export type Basis = "empirical" | "model" | "assumption";

export type Category = "physical" | "people" | "language" | "legal" | "governance" | "commercial";

/** A numeric world variable: a number, a capability (0..100) or an organisational variable. */
export interface VarDef {
  id: string;
  label: string;
  group: "numbers" | "capabilities" | "organisation" | "market" | "hidden";
  /** Utility normalisation: a change of `scale` counts as 1 unit for an actor. */
  scale: number;
  min?: number;
  max?: number;
  unit?: string;
  digits?: number;
  /** Shown to leadership (false = internal model variable). */
  show?: boolean;
  /** Higher is better for the company (for colouring deltas). */
  goodUp?: boolean;
  hint?: string;
}

/**
 * Paths:
 *   "<var>"                     a numeric variable in state.v
 *   "flag:<id>"                 a flag in state.flags (value true/false)
 *   "actor:<id>.active"         whether an actor exists / takes part
 *   "actor:<id>.w.<var>"        an actor's incentive weight on a variable (changing it changes behaviour)
 */
export type Path = string;

export interface Effect {
  path: Path;
  op?: "add" | "mul" | "set";
  /** Number, sampled range [min, max], or boolean for flags / actor.active. */
  value: number | [number, number] | boolean;
  /** Quarters until the effect lands (0 = this quarter). */
  delay?: number;
  note?: string;
}

interface CondMeta {
  /** Shown to leadership when the condition blocks a decision. */
  why?: string;
  /** Topic the blocker belongs to (for the Analyst's relevance and the records line). */
  topic?: string;
}
export type Cond = CondMeta &
  ({ has: string } | { lacks: string } | { anyFlag: string[] } | { path: string; gte?: number; lte?: number } | { active: string } | { decided: string });

export interface ReactionDef {
  id: string;
  /** Short verb phrase, e.g. "Route local decisions back through headquarters". */
  label: string;
  effects: Effect[];
  /** Cost to the actor in its own utility units (effort, reputation). */
  cost?: number;
  /** Intrinsic attractiveness not captured by the incentive variables (e.g. an outside job offer). */
  bias?: number;
  when?: Cond[];
  /** Leading indicator leadership could watch in the real world. */
  signal?: string;
  topics?: string[];
  /** Quarters before the actor can repeat this reaction (default 2). */
  cooldown?: number;
  /**
   * The actor's net benefit of this option is a model variable (e.g. what switching supplier is worth
   * to a workshop). Used when the benefit is not a change in the actor's own incentive variables.
   */
  gainFrom?: string;
  /** Leaving the game (e.g. a resignation): attractiveness = bias + unmet targets, not a utility change. */
  exit?: boolean;
  /** Optional explicit friction tags (otherwise derived from the topics via Scenario.topicFrictions). */
  frictions?: Friction[];
}

export interface ActorDef {
  id: string;
  name: string;
  role: string;
  group: "internal" | "external";
  /** 0..1: how much its behaviour and tensions weigh. */
  influence: number;
  /** Utility weights over variables the actor can observe (its incentives). */
  incentives: Record<string, number>;
  /** Aspiration levels; an unmet target creates pressure to act even without a fresh loss. */
  targets?: Record<string, { gte?: number; lte?: number }>;
  /** Pressure (utility units) needed before the actor acts at all. */
  threshold: number;
  reactions: ReactionDef[];
  active?: boolean;
  /** Human-readable incentive line, e.g. "Bonus on local revenue and own decision rights". */
  incentiveNote: string;
  topics?: string[];
  /** Stakeholder group for the Threats/Data panels (default: internal → leadership/employees, external → partners). */
  stakeholder?: Stakeholder;
}

export interface DecisionDef {
  id: string;
  title: string;
  category: Category;
  summary: string;
  requires?: Cond[];
  /** The decision is not available when any of these flags is set (binding commitments, choices made). */
  excludes?: string[];
  effects: Effect[];
  topics: string[];
  /** One line per non-obvious consequence, for the preview (what the engine will actually do). */
  consequences?: string[];
  assumptions?: { text: string; basis: Basis }[];
  /** Can be taken only once per path (default true). */
  once?: boolean;
  /** Execution load when taken in a package (default 1; large physical moves 2+). */
  load?: number;
  /** Optional extra friction tags (added to the ones derived from category, topics, requirements and actors hit). */
  frictions?: Friction[];
  /** A headline move of the story (e.g. the first store openings): always shown in the stage carousel when feasible. */
  headlineMove?: boolean;
}

export interface EventDef {
  id: string;
  title: string;
  /** Chance per quarter. */
  rate: number;
  basis: Basis;
  source?: string;
  when?: Cond[];
  effects: Effect[];
  topics: string[];
  signal?: string;
  /** Rare, high-impact event (a "wild card"): shown separately, always an assumption. */
  wildcard?: boolean;
  /** One line: why it could happen. */
  why?: string;
  /** Who is affected / acts (Threats panel). */
  stakeholder?: Stakeholder;
  /** Optional explicit friction tags (otherwise derived from the topics). */
  frictions?: Friction[];
}

/**
 * A background world view (macro, labour market, regulatory, operating environment). Never chosen by the user:
 * the engine measures how many simulated runs of a step look like it, and links it to the threats it raises.
 * A run is consistent with the view when any of `anyKey` occurred in it, or all of `when` hold on its end state;
 * `score` (0..1) replaces both when given, for a graded fit.
 */
export interface WorldViewDef {
  id: string;
  kind: "macro" | "labour" | "regulatory" | "operating";
  title: string;
  summary: string;
  anyKey?: string[];
  when?: Cond[];
  score?: (s: WorldState, keys: ReadonlySet<string>) => number;
  /** What this world view makes more likely: occurrence keys ("event:x", "reaction:actor.r", "tension:a|b"), "actor:<id>" or "topic:<id>". */
  raises: string[];
  signal?: string;
}

/** How much change the organisation can absorb in one quarter, and what overload costs. */
export interface CapacityDef {
  /** Load units the organisation can take on this quarter (from the state before the package). */
  of: (s: WorldState) => number;
  /** Applied once per unit of excess load (deterministic). */
  overload: Effect[];
  /** Event that may happen when overloaded (a normal event with rate 0, so it never fires on its own). */
  eventId?: string;
  /** Chance of that event per unit of excess load (capped at 0.9). */
  chancePerUnit?: number;
}

export type Coverage = "thorough" | "mentioned" | "assumed_fine";

export interface MeetingRecord {
  id: string;
  date: string;
  title: string;
  synthetic: boolean;
  topics: { topic: string; depth: Coverage; note: string }[];
}

export interface Evidence {
  id: string;
  label: string;
  value: string;
  kind: "public_fact" | "synthetic_internal" | "model_assumption";
  source?: string;
  asOf?: string;
}

export interface Scenario {
  id: string;
  company: string;
  question: string;
  startQuarter: { year: number; q: number };
  vars: VarDef[];
  initial: { v: Record<string, number>; flags: string[] };
  actors: ActorDef[];
  decisions: DecisionDef[];
  events: EventDef[];
  topics: Record<string, string>;
  records: MeetingRecord[];
  evidence: Evidence[];
  /** Recompute derived variables from the current state (pure, no randomness). */
  model: (s: WorldState) => void;
  /** End-of-quarter dynamics: accumulation, decay, resets. */
  close: (s: WorldState) => void;
  /** Variables used to pick the representative run (medoid). */
  medoidVars: string[];
  /** Variables for the headline numbers strip. */
  headline: string[];
  /** Tension cost per severity point per quarter. */
  tensionCost: Effect[];
  notice: string;
  /** Optional: execution capacity for decision packages. */
  capacity?: CapacityDef;
  /** Optional: background world views for the Threats panel (stage view). */
  worldViews?: WorldViewDef[];
  /** Optional: which kinds of friction each topic stands for (stage view tags). */
  topicFrictions?: Record<string, Friction[]>;
}

export interface Pending {
  due: number;
  path: Path;
  op: "add" | "mul" | "set";
  value: number | boolean;
  source: string;
  note?: string;
}

export interface LogEntry {
  quarter: number;
  kind: "decision" | "landed" | "reaction" | "event" | "tension" | "blocked";
  actorId?: string;
  refId: string;
  text: string;
  /** Model share of this choice among the actor's options (reactions) or the event rate. */
  likelihood?: number;
  basis?: Basis;
}

export interface Tension {
  id: string;
  /** Actor that gains, actor that loses. */
  a: string;
  b: string;
  cause: string;
  severity: number;
  vars: string[];
  since: number;
  /** Last quarter the tension was created or sharpened (an occurrence of that quarter). */
  updated: number;
}

export interface ActorState {
  active: boolean;
  w: Record<string, number>;
  last: Record<string, number>;
  /** Utility at quarter 0 (stance baseline). */
  u0: number;
}

export interface WorldState {
  quarter: number;
  v: Record<string, number>;
  flags: string[];
  actors: Record<string, ActorState>;
  pending: Pending[];
  tensions: Tension[];
  decided: string[];
  log: LogEntry[];
}

export interface Occurrence {
  key: string;
  kind: "reaction" | "event" | "tension";
  title: string;
  actorId?: string;
  share: number;
  basis: Basis;
  /** Mean difference with vs. without this occurrence (cumulative cash in the scenario's money unit, capability average). */
  impactCash: number;
  impactCaps: number;
  inSettled: boolean;
  signal?: string;
  topics: string[];
  why: string;
  /** Below MIN_SHARE of runs ("possible" rather than "likely"). */
  minor?: boolean;
  wildcard?: boolean;
}

export interface Finding {
  id: string;
  type: "risk" | "opportunity" | "tension" | "blocked" | "gap";
  headline: string;
  why: string;
  records: string;
  basis: Basis;
  share?: number;
  score: number;
  coverage: number;
  topics: string[];
  signal?: string;
  addressedBy: string[];
  /** Two decisions that address this together and can be taken in the same quarter. */
  package?: string[];
  wildcard?: boolean;
}

export interface OptionView {
  id: string;
  title: string;
  category: Category;
  summary: string;
  feasible: boolean;
  blockedBy: string[];
  suggested: boolean;
  reason?: string;
}

export interface StepResult {
  decisionId: string;
  /** The decisions taken this quarter, in order (empty = continue). */
  decisionIds?: string[];
  /** Package decisions that were not possible in order and were skipped. */
  skipped?: { id: string; why: string }[];
  runs: number;
  settledRun: number;
  occurrences: Occurrence[];
  spread: Record<string, { p10: number; p50: number; p90: number }>;
  findings: Finding[];
  options: OptionView[];
  headline: string;
}

export interface TreeNode {
  id: string;
  parentId: string | null;
  decisionId: string | null;
  /** All decisions of this quarter (a package); decisionId is the first. */
  decisionIds?: string[];
  kind: "root" | "decision" | "continue" | "stress";
  label: string;
  state: WorldState;
  result: StepResult | null;
  children: string[];
  notes: string[];
}

export interface Tree {
  scenarioId: string;
  seed: string;
  rootId: string;
  nodes: Record<string, TreeNode>;
  counter: number;
}
