// Contract between the engine and the cinematic UI (docs/recon-core/PROMPT_UI_CINEMATIC.md §3B).
// The engine groups everything a step produces into three groups: Decisions, Threats (with the background
// world views embedded) and Data. The UI renders only this; it never reads engine internals.
import type { Basis, Category, Evidence } from "./types";

/** Kinds of friction the engine models every round (§3A): not only capacity and cost. */
export type Friction = "internal" | "talent" | "language" | "legal" | "stakeholder" | "capacity" | "market";

export type Stakeholder = "employees" | "suppliers" | "partners" | "authorities" | "competitors" | "leadership" | "customers";

/** One option of the carousel. No numbers are shown in the UI: `weight` drives cloud size and density. */
export interface StageDecision {
  id: string;
  title: string;
  category: Category;
  summary: string;
  /** 0..1, relative weight among the options of this step (the top option is 1). Drives cloud size + density. */
  weight: number;
  /** 0..1, chance the decision lands as intended (share of runs without a blocking friction). Shown only in Data. */
  realisation: number;
  /** Basis of `realisation`. */
  basis: Basis;
  suggested: boolean;
  /** Why the Analyst suggests it (one line), if suggested. */
  reason?: string;
  /** Frictions this decision will run into (for the Data drawer). */
  frictions: Friction[];
}

/** An option that is not possible yet ("NOT POSSIBLE YET" in the AI analysis panel). */
export interface StageBlocked {
  id: string;
  title: string;
  category: Category;
  why: string[];
}

/** Background world view (macro, labour market, regulation, operating environment). Never chosen by the user. */
export interface WorldView {
  id: string;
  kind: "macro" | "labour" | "regulatory" | "operating";
  /** e.g. "Macro scenario A: Stricter regulation of consumer data" */
  title: string;
  summary: string;
  /** 0..1, share of the simulated runs that look like this world view at this step. */
  share: number;
  basis: Basis;
  /** Keys of the threats (StageThreat.key) this world view makes more likely. */
  raises: string[];
  signal?: string;
}

export interface StageThreat {
  key: string;
  title: string;
  kind: "reaction" | "event" | "tension" | "blindspot" | "wildcard";
  /** Who reacts / who is affected, when it is a stakeholder effect. */
  stakeholder?: Stakeholder;
  frictions: Friction[];
  /** 0..1 share of runs where it happened (absent for blind spots). */
  share?: number;
  basis: Basis;
  /** 0..1 relative severity at this step (for ordering and the orange tag). */
  severity: number;
  why: string;
  signal?: string;
  /** World views (WorldView.id) under which this threat is more likely. */
  worldViewIds: string[];
}

export interface StageInsight {
  text: string;
  tag?: "RISK" | "WEAK SPOT" | "OPPORTUNITY" | "TENSION";
  /** What the leadership records say about it, one line. */
  records?: string;
}

export interface StageAnalysis {
  /** One short sentence: the AI's read of the current situation. */
  headline: string;
  notPossibleYet: { title: string; why: string }[];
  /** At most 3. */
  keepInMind: StageInsight[];
}

export interface StageData {
  /** Assumptions behind the decisions and likelihoods of this step. */
  assumptions: { text: string; basis: Basis; decisionId?: string }[];
  /** How the stakeholders reacted / will react (employees, suppliers, partners …). */
  stakeholderEffects: { who: string; stakeholder: Stakeholder; effect: string; direction: -1 | 0 | 1 }[];
  /** The reasoning chain from the decision to the current situation, in order. */
  reasoning: string[];
  /** Headline numbers with spread over the runs. */
  numbers: { label: string; value: string; p10?: string; p90?: string; basis: Basis }[];
  /** How likelihoods were produced (one line, e.g. "160 seeded runs of one quarter, representative run shown"). */
  method: string;
  sources: Evidence[];
}

export interface StageView {
  nodeId: string;
  quarterLabel: string;
  /** The decision(s) taken to reach this node; null at the start (the UI then shows `question`). */
  current: { title: string; decisionIds: string[] } | null;
  question: string;
  company: string;
  /** Options that were offered at the previous step but not chosen (flank the top cloud). Max 4, best first. */
  previousOptions: { id: string; title: string }[];
  /** Carousel options, best first. Max 7 (the UI adds its own "Write your own decision" slot). */
  decisions: StageDecision[];
  blocked: StageBlocked[];
  threats: { items: StageThreat[]; worldViews: WorldView[] };
  analysis: StageAnalysis;
  data: StageData;
}
