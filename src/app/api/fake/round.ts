// Fake round loop: parse / suggest / run / more / choose / report.
// Plausible, deterministic, built from the packs. Numbers are illustrative only;
// the real engine (trajectory sampling + state model) replaces all of this.
//
// What the fake does, so the war room can be driven for many rounds and branches:
// - every round activates a different set of actors from the packs, in three waves;
// - each actor gets 2–3 reaction options from its own action menu (pack data);
// - three worlds (baseline / critical risk / discovery) are different picks through those options;
// - a small stand-in state model advances one quarter per chosen world (stores open from the
//   pipeline, revenue ramps, cash moves, tripwires and opportunities update);
// - "more futures" returns further combinations of the same reaction options.
// Surprises are keyed by (seed, decision node, round), never by the move (common random numbers, U6).
import type {
  ActionDef,
  ActorDef,
  ActorReaction,
  AgentTraceStep,
  Assumption,
  Effect,
  Evidence,
  FutureWorld,
  GameContext,
  GameTree,
  KpiDistribution,
  KpiKey,
  Kpis,
  LeverAction,
  LeverId,
  Mechanism,
  Move,
  Opportunity,
  PipelineEntry,
  ReactionOption,
  ReactionTree,
  Report,
  RoundResult,
  SurpriseCandidate,
  TrajectoryStats,
  TreeNode,
  Tripwire,
  WorldEvent,
  WorldState,
} from "../../../engine/types";
import { money, quarterLabel } from "../../lib/format";
import type { ChooseWorldResult, ParseMoveResult, SuggestMovesResult } from "../types";

// ---------------------------------------------------------------------------
// Small deterministic helpers (no Math.random, no clock)
// ---------------------------------------------------------------------------

function h32(...keys: (string | number)[]): number {
  const s = keys.join("|");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Deterministic value in [0, 1). */
function unit(...keys: (string | number)[]): number {
  return h32(...keys) / 4294967296;
}

function hash(s: string): string {
  return h32(s).toString(36);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function lower(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// ---------------------------------------------------------------------------
// Free text → Move (Strategy Analyst stand-in)
// ---------------------------------------------------------------------------

const KEYWORDS: { re: RegExp; lever: LeverId; action: string; label: string }[] = [
  { re: /price|discount|cheap|undercut|premium/i, lever: "price", action: "adjust_price", label: "a pricing change" },
  { re: /store|open|site|footprint|shop/i, lever: "capacity", action: "open_stores", label: "a change in store capacity" },
  { re: /city|region|locat|capital|coast/i, lever: "location", action: "select_cities", label: "a location choice" },
  { re: /online|e-?com|web|click|marketplace|b2b|workshop/i, lever: "channel", action: "enable", label: "a channel change" },
  { re: /market|campaign|brand|aware|advert/i, lever: "marketing", action: "set_spend", label: "a marketing push" },
  { re: /acqui|buy|partner|jv|joint|franchise|supplier|landlord/i, lever: "partnership", action: "negotiate", label: "a partnership or deal" },
  { re: /budget|capex|financ|loan|capital|invest/i, lever: "finance", action: "set_budget", label: "a financing decision" },
  { re: /hire|staff|manager|team|wage|train/i, lever: "people", action: "hire", label: "a people decision" },
  { re: /logist|warehouse|dc|deliver|supply/i, lever: "operations", action: "adjust_logistics", label: "an operations change" },
  { re: /wait|delay|pause|later|accelerat|faster/i, lever: "timing", action: "adjust_timing", label: "a timing change" },
  { re: /exit|close|withdraw|stop/i, lever: "exit", action: "scale_back", label: "a scale-back" },
];

export function fakeParseMove(text: string): ParseMoveResult {
  const trimmed = text.trim();
  const hits = KEYWORDS.filter((k) => k.re.test(trimmed));
  const amount = /(\d+(?:[.,]\d+)?)/.exec(trimmed)?.[1];
  const actions: LeverAction[] = (hits.length > 0 ? hits : [{ lever: "operations" as LeverId, action: "custom", label: "an operational change" }]).map((h) => ({
    lever: h.lever,
    action: h.action,
    params: (amount ? { note: trimmed, amount: Number(amount.replace(",", ".")) } : { note: trimmed }) as LeverAction["params"],
    timing: "now" as const,
  }));
  const requiredAssumptions: Assumption[] = [];
  const warnings: string[] = [];
  if (hits.length === 0) {
    warnings.push("Could not map this onto a specific lever; treated as an operational change.");
    requiredAssumptions.push({
      id: "as-custom-unmapped",
      text: `"${trimmed}" has no measurable effect until its cost and timing are stated.`,
      confidence: "placeholder",
      provenance: "assumption",
      owner: "strategy_analyst",
      editable: true,
    });
  }
  if (!amount) {
    requiredAssumptions.push({
      id: "as-custom-size",
      text: "No size or budget was given; a moderate scale is assumed.",
      confidence: "assumption",
      provenance: "assumption",
      owner: "strategy_analyst",
      editable: true,
    });
  }
  if (hits.some((h) => h.lever === "partnership" || h.lever === "people")) {
    requiredAssumptions.push({
      id: "as-custom-counterparty",
      text: "The other side is assumed willing to talk; its answer is simulated, not decided here.",
      confidence: "assumption",
      provenance: "assumption",
      owner: "strategy_analyst",
      editable: true,
    });
  }
  const labels = hits.map((h) => h.label);
  return {
    move: {
      id: `move-custom-${hash(trimmed)}`,
      title: trimmed.length > 64 ? `${trimmed.slice(0, 61)}…` : trimmed,
      posture: /wait|delay|pause/i.test(trimmed) ? "wait" : /exit|close|withdraw/i.test(trimmed) ? "retreat" : /defend|protect|lock|secure/i.test(trimmed) ? "defend" : /attack|undercut|aggress|launch|campaign/i.test(trimmed) ? "attack" : "adapt",
      actions,
      rationale: trimmed,
      source: "player_custom",
      assumptions: requiredAssumptions,
    },
    interpretation: labels.length > 0 ? `${cap(labels.join(" plus "))}${amount ? ` (${amount})` : ""}.` : "An operational change with no direct lever.",
    warnings,
    requiredAssumptions,
  };
}

// ---------------------------------------------------------------------------
// Suggested moves (Strategy Analyst stand-in): one per posture, varying with the state
// ---------------------------------------------------------------------------

function taken(state: WorldState, key: string): boolean {
  return state.company.strategy.activeMoves.some((m) => m.id.endsWith(`-${key}`) || m.id.includes(`-${key}+`) || m.id.includes(`+${key}`));
}

export function fakeSuggestMoves(state: WorldState, ctx: GameContext): SuggestMovesResult {
  const { industry, country } = ctx;
  const leader = industry.competitors[0];
  const leaderName = leader?.name ?? "The leader";
  const cur = industry.currency;
  const k = state.company.kpis;
  const mk = (key: string, title: string, posture: Move["posture"], rationale: string, actions: LeverAction[]): Move => ({
    id: `move-r${state.meta.round}-${key}`,
    title,
    posture,
    actions,
    rationale,
    source: "analyst",
  });
  const usedCities = new Set([...state.company.footprint.map((f) => f.city), ...state.company.pipeline.map((p) => p.city)]);
  const nextCity = country.cities.find((c) => !usedCities.has(c.id)) ?? country.cities[0];
  const leaderPrice = leader ? state.actors[leader.id]?.kpis.priceIndex ?? 1 : 1;
  const priceMatched = leader ? leaderPrice < (leader.priceIndex.value ?? 1) - 0.01 : false;
  const hasB2b = state.company.strategy.channels.includes("b2b");

  const attack: Move[] = [
    mk("campaign", "Launch a seasonal awareness campaign", "attack", "Awareness, not price, limited earlier entrants; the next peak is the cheapest moment to buy it.", [
      { lever: "marketing", action: "set_spend", params: { marketingQ: 600_000 }, timing: "now" },
    ]),
    mk("expand", `Open two more stores in ${nextCity?.name ?? "a second city"}`, "attack", "A second city spreads the fixed country cost and makes the chain visible beyond one region.", [
      { lever: "capacity", action: "open_stores", params: { n: 2 }, timing: "now" },
      { lever: "location", action: "select_cities", params: { cities: [nextCity?.id ?? "city"] }, timing: "now" },
    ]),
    mk("undercut", "Cut the price index by a further three points", "attack", `Reopens the gap on the comparable basket after ${leaderName}'s response.`, [
      { lever: "price", action: "adjust_price", params: { deltaPct: -3 }, timing: "now" },
    ]),
  ];
  const defend: Move[] = [
    mk("lease", "Lock two-year rent caps before trading history exists", "defend", "Landlords ask an entrant premium until the first stores trade; fix the terms now.", [
      { lever: "partnership", action: "negotiate", params: { counterparty: "landlords", term: "rent_cap" }, timing: "now" },
    ]),
    mk("private-label", "Hold price and move the launch offer to private label", "defend", `${leaderName} can match branded lines, not the company's own range.`, [
      { lever: "assortment", action: "push_private_label", params: { sharePct: 40 }, timing: "now" },
    ]),
    mk("tranche", "Agree tranche conditions with finance before the next openings", "defend", "A held tranche costs a seasonal peak; agreeing the gates in advance removes the surprise.", [
      { lever: "finance", action: "agree_gates", params: { gate: "cash_and_margin" }, timing: "now" },
    ]),
  ];
  const adapt: Move[] = [
    mk("service", "Add fitting and service bays to every store", "adapt", `${leaderName} can match prices in weeks but not a service format.`, [
      { lever: "assortment", action: "add_service", params: { service: "fitting" }, timing: "next_quarter" },
    ]),
    mk("b2b", "Open trade accounts for independent workshops", "adapt", "Workshops buy all year, which evens out the seasonal swing of consumer demand.", [
      { lever: "channel", action: "enable", params: { channel: "b2b" }, timing: "now" },
    ]),
    mk("collect", "Add same-day click and collect", "adapt", "Uses the stores as local stock points; online demand does not wait for awareness of the store brand.", [
      { lever: "channel", action: "enable", params: { channel: "click_collect" }, timing: "now" },
    ]),
  ];
  const wait: Move[] = [
    mk("hold-signal", "Delay the next openings one quarter and watch the price signal", "wait", `One more quarter shows whether ${leaderName} matches broadly or only on overlap.`, [
      { lever: "timing", action: "delay", params: { quarters: 1 }, timing: "now" },
    ]),
  ];
  const retreat: Move[] = [
    mk("slow", "Slow the rollout to one opening per quarter", "retreat", `Keeps about ${money(Math.max(0, k.cash) * 0.3, cur)} uncommitted until the first peak is in.`, [
      { lever: "timing", action: "set_pace", params: { storesPerQuarter: 1 }, timing: "now" },
    ]),
    mk("pause", "Pause all openings that are not yet under construction", "retreat", "Stops further capex while the stores already open prove the format.", [
      { lever: "exit", action: "scale_back", params: { scope: "pipeline" }, timing: "now" },
    ]),
  ];

  const first = (pool: Move[], prefer?: string): Move => {
    const fresh = pool.filter((m) => !taken(state, m.id.replace(/^move-r\d+-/, "")));
    const preferred = prefer ? fresh.find((m) => m.id.endsWith(`-${prefer}`)) : undefined;
    return preferred ?? fresh[0] ?? pool[pool.length - 1];
  };
  const lowCash = k.cash < ctx.company.entryDefaults.entryBudget.value * 0.35;
  const moves: Move[] = [
    first(attack, k.awareness >= 0.16 ? "expand" : undefined),
    first(defend, priceMatched ? "private-label" : undefined),
    first(adapt, hasB2b ? "collect" : undefined),
    first(wait),
    first(retreat, lowCash ? "pause" : undefined),
  ];
  return { moves, opportunities: state.opportunities };
}

// ---------------------------------------------------------------------------
// Reaction impacts: what each action-menu reaction does in the stand-in model
// ---------------------------------------------------------------------------

interface Impact {
  /** -1 bad for the company, +1 good. */
  tone: -1 | 0 | 1;
  /** `{actor}` is replaced with the actor's name. */
  headline: string;
  changed: string;
  /** Tail of the causal chain (after the reaction itself). */
  chain: string[];
  kpis: string[];
  /** One-quarter modifiers. */
  demand?: number;
  cost?: number;
  gm?: number;
  awareness?: number;
  cash?: number;
  /** Quarters the stores due this round slip. */
  delay?: number;
  opportunity?: { kind: "opportunity" | "threat"; title: string; description: string; levers: LeverId[]; action: LeverAction; moveTitle: string; posture: Move["posture"]; urgency: 1 | 2 | 3; forces?: boolean };
}

const IMPACT: Record<string, Impact> = {
  price_match: {
    tone: -1,
    headline: "{actor} matches prices on overlapping lines",
    changed: "{actor} price index −5%",
    chain: ["Price gap closes", "Gross margin falls", "Break-even moves out"],
    kpis: ["grossMarginPct", "ebitQ", "cash"],
    gm: -1.2,
    opportunity: {
      kind: "threat",
      title: "The price gap is closing on overlapping lines",
      description: "The comparable basket is no longer visibly cheaper. Compete where a price match cannot follow.",
      levers: ["assortment", "marketing"],
      action: { lever: "assortment", action: "push_private_label", params: { sharePct: 40 }, timing: "now" },
      moveTitle: "Shift the offer to private label where a price match cannot follow",
      posture: "defend",
      urgency: 3,
    },
  },
  open_nearby: {
    tone: -1,
    headline: "{actor} announces a blocking store next to the first site",
    changed: "{actor} stores +1",
    chain: ["Shared catchment", "Sales per store under plan", "Ramp-up stretches"],
    kpis: ["revenueQ", "marketSharePct"],
    demand: -0.06,
    opportunity: {
      kind: "threat",
      title: "A blocking store splits the first catchment",
      description: "The incumbent opens next door. The next sites can still be chosen away from its estate.",
      levers: ["location", "timing"],
      action: { lever: "location", action: "reselect_sites", params: { rule: "avoid_overlap" }, timing: "now" },
      moveTitle: "Move the next sites away from the incumbent's estate",
      posture: "adapt",
      urgency: 2,
    },
  },
  loyalty_campaign: {
    tone: -1,
    headline: "{actor} runs a loyalty campaign for its members",
    changed: "Demand −4% for the quarter",
    chain: ["Members stay put", "Trial slows", "Awareness converts later"],
    kpis: ["revenueQ", "awareness"],
    demand: -0.04,
  },
  volume_deals: {
    tone: -1,
    headline: "{actor} answers with multi-buy deals instead of list-price cuts",
    changed: "Demand −3% for the quarter",
    chain: ["Basket value shifts to the incumbent", "Price comparison gets harder", "Entrant's price message blurs"],
    kpis: ["revenueQ"],
    demand: -0.03,
  },
  lock_in_workshops: {
    tone: -1,
    headline: "{actor} locks workshop accounts into annual contracts",
    changed: "Workshop accounts harder to win",
    chain: ["B2B accounts unavailable for a year", "Seasonal swing stays", "Store economics rest on consumers alone"],
    kpis: ["b2bRevenueQ", "revenueQ"],
    demand: -0.02,
  },
  service_bundle: {
    tone: -1,
    headline: "{actor} bundles service with every purchase",
    changed: "Demand −2% for the quarter",
    chain: ["Service becomes the comparison", "A parts-only offer looks thin", "Pressure to add service bays"],
    kpis: ["revenueQ", "nps"],
    demand: -0.02,
  },
  trial: {
    tone: 1,
    headline: "{actor} try the new chain",
    changed: "Awareness +3 pts",
    chain: ["Early buyers come for the seasonal purchase", "Word of mouth starts", "Awareness compounds into the next peak"],
    kpis: ["awareness", "revenueQ"],
    demand: 0.07,
    awareness: 0.03,
    opportunity: {
      kind: "opportunity",
      title: "Early buyers are trying the chain",
      description: "Trial is highest around the seasonal peak. Converting it into repeat visits is cheapest now.",
      levers: ["marketing", "assortment"],
      action: { lever: "marketing", action: "set_spend", params: { marketingQ: 450_000 }, timing: "now" },
      moveTitle: "Convert trial buyers before the next seasonal peak",
      posture: "attack",
      urgency: 2,
    },
  },
  wait_and_see: {
    tone: -1,
    headline: "{actor} wait until the next seasonal purchase",
    changed: "Demand −4% for the quarter",
    chain: ["Habit holds", "Stores trade under plan", "Fixed cost weighs on the quarter"],
    kpis: ["revenueQ", "ebitQ"],
    demand: -0.04,
  },
  open_account: {
    tone: 1,
    headline: "{actor} open trade accounts",
    changed: "B2B demand +4%",
    chain: ["Year-round orders", "Seasonal swing evens out", "Store fixed cost covered earlier"],
    kpis: ["b2bRevenueQ", "revenueQ"],
    demand: 0.04,
    opportunity: {
      kind: "opportunity",
      title: "Workshops are opening trade accounts",
      description: "Trade demand is steady through the year. A delivery promise would hold it.",
      levers: ["channel", "operations"],
      action: { lever: "channel", action: "enable", params: { channel: "b2b" }, timing: "now" },
      moveTitle: "Back the workshop accounts with a delivery promise",
      posture: "adapt",
      urgency: 2,
    },
  },
  ask_price_protection: {
    tone: -1,
    headline: "{actor} ask for twelve months of price protection",
    changed: "Gross margin −0.6 pts",
    chain: ["Fixed prices on trade lines", "Supplier increases cannot be passed on", "Margin erodes quietly"],
    kpis: ["grossMarginPct"],
    gm: -0.6,
  },
  rent_premium: {
    tone: -1,
    headline: "{actor} ask an entrant premium on the first leases",
    changed: "Store opex +3%",
    chain: ["No local trading history", "Higher rent and longer terms", "Fixed cost base rises", "Exit gets more expensive"],
    kpis: ["opexQ", "cash"],
    opportunity: {
      kind: "threat",
      title: "First leases carry an entrant premium",
      description: "Rents come above market with long terms. A guarantee or a multi-site commitment changes the conversation.",
      levers: ["partnership", "finance"],
      action: { lever: "partnership", action: "negotiate", params: { counterparty: "landlords", term: "parent_guarantee" }, timing: "now" },
      moveTitle: "Offer a parent guarantee in exchange for market rent",
      posture: "defend",
      urgency: 2,
    },
  },
  offer_incentive: {
    tone: 1,
    headline: "{actor} offer rent-free months to fill a vacancy",
    changed: "Store opex −2% for the quarter",
    chain: ["A landlord with vacancies competes for the tenant", "Rent-free months", "Lower fixed cost in year 1"],
    kpis: ["opexQ", "cash"],
    cost: -0.02,
    cash: 180_000,
    opportunity: {
      kind: "opportunity",
      title: "A multi-site lease with rent-free months is on the table",
      description: "A retail-park owner with vacancies offers rent-free months for a multi-site commitment. The offer lapses next quarter.",
      levers: ["partnership", "capacity"],
      action: { lever: "partnership", action: "negotiate", params: { counterparty: "landlords", term: "multi_site" }, timing: "now" },
      moveTitle: "Sign the multi-site lease with rent-free months",
      posture: "attack",
      urgency: 3,
    },
  },
  exclusivity_clause: {
    tone: -1,
    headline: "{actor} enforce an anchor tenant's exclusivity clause",
    changed: "One site blocked; openings slip a quarter",
    chain: ["A signed site falls through", "Openings slip a quarter", "A seasonal peak is missed"],
    kpis: ["storesOpen", "revenueQ"],
    delay: 1,
  },
  restrict_supply: {
    tone: -1,
    headline: "{actor} limit branded supply to the entrant",
    changed: "Gross margin −1 pt; demand −3%",
    chain: ["Key brands missing from the shelf", "Grey-market sourcing at worse terms", "Margin and range credibility fall"],
    kpis: ["grossMarginPct", "revenueQ"],
    gm: -1,
    demand: -0.03,
    opportunity: {
      kind: "threat",
      title: "Branded supply is being limited",
      description: "Suppliers protect incumbent volumes. The home-market contracts are the lever they respect.",
      levers: ["partnership", "assortment"],
      action: { lever: "partnership", action: "negotiate", params: { counterparty: "suppliers", term: "group_volume" }, timing: "now" },
      moveTitle: "Tie the new market to the group supply contracts",
      posture: "defend",
      urgency: 3,
    },
  },
  standard_terms: {
    tone: 0,
    headline: "{actor} offer list-price terms without rebates",
    changed: "Gross margin −0.3 pts",
    chain: ["No volume rebate at entrant scale", "Margin a little under the home market"],
    kpis: ["grossMarginPct"],
    gm: -0.3,
  },
  merger_review: {
    tone: -1,
    headline: "{actor} opens a phase-1 review",
    changed: "Deal timeline +1 quarter",
    chain: ["Notification and waiting period", "Openings slip a quarter", "Costs run without revenue"],
    kpis: ["storesOpen", "cash"],
    delay: 1,
  },
  pricing_inquiry: {
    tone: -1,
    headline: "{actor} opens an inquiry into reference-price claims",
    changed: "Launch campaign wording under review",
    chain: ["Price claims must be documented", "Campaign is toned down", "Trial builds more slowly"],
    kpis: ["awareness"],
    demand: -0.02,
    awareness: -0.01,
  },
  public_statement: {
    tone: 0,
    headline: "{actor} issues a public statement on employment terms",
    changed: "Hiring terms under public scrutiny",
    chain: ["Terms become a public topic", "Hiring must follow the collective agreement visibly"],
    kpis: ["nps"],
  },
  organise_staff: {
    tone: -1,
    headline: "{actor} organises the new stores' staff",
    changed: "Staff cost +1%",
    chain: ["Shop stewards elected", "Rostering flexibility narrows", "Staff cost per store rises"],
    kpis: ["opexQ"],
    cost: 0.01,
  },
  price_comparison_story: {
    tone: 1,
    headline: "{actor} run a price comparison that favours the entrant",
    changed: "Awareness +2 pts",
    chain: ["Free reach at launch", "Price message is believed", "Trial rises without media spend"],
    kpis: ["awareness", "revenueQ"],
    demand: 0.03,
    awareness: 0.02,
  },
  critical_story: {
    tone: -1,
    headline: "{actor} run a critical story about the entry",
    changed: "Demand −4% for the quarter",
    chain: ["Negative first impression", "Trial slows", "More marketing needed for the same awareness"],
    kpis: ["awareness", "revenueQ"],
    demand: -0.04,
  },
  capex_freeze: {
    tone: -1,
    headline: "{actor} freezes uncommitted capex",
    changed: "Openings slip a quarter",
    chain: ["Cash below the comfort level", "Uncommitted capex frozen", "Openings slip", "Fixed country cost runs without stores"],
    kpis: ["storesOpen", "cash"],
    delay: 1,
    opportunity: {
      kind: "threat",
      title: "Uncommitted capex is frozen",
      description: "Finance has stopped the openings that are not yet under construction. Agreeing the release conditions restarts the plan.",
      levers: ["finance", "timing"],
      action: { lever: "finance", action: "agree_gates", params: { gate: "cash_and_margin" }, timing: "now" },
      moveTitle: "Agree release conditions for the frozen capex",
      posture: "defend",
      urgency: 3,
      forces: true,
    },
  },
  demand_business_case: {
    tone: -1,
    headline: "{actor} holds the next tranche until the case is re-forecast",
    changed: "Next capex tranche on hold",
    chain: ["Margin below the approved case", "Tranche held for a re-forecast", "Openings wait for the answer"],
    kpis: ["cash", "storesPipeline"],
    opportunity: {
      kind: "threat",
      title: "The next tranche waits for a revised business case",
      description: "Finance wants the margin re-forecast before releasing more capex.",
      levers: ["finance"],
      action: { lever: "finance", action: "agree_gates", params: { gate: "revised_case" }, timing: "now" },
      moveTitle: "Present a revised case with explicit gates",
      posture: "defend",
      urgency: 2,
    },
  },
  flag_capacity: {
    tone: -1,
    headline: "{actor} flags that the distribution centre is at its limit",
    changed: "Service level at risk beyond the current stores",
    chain: ["Replenishment shared with the home market", "Out-of-stocks in the peak", "Home stores feel it first"],
    kpis: ["homeMarketStrain", "nps"],
    demand: -0.02,
    opportunity: {
      kind: "threat",
      title: "Distribution capacity is at its limit",
      description: "More stores need a local carrier or stock point before the next peak.",
      levers: ["operations"],
      action: { lever: "operations", action: "adjust_logistics", params: { setup: "local_carrier" }, timing: "next_quarter" },
      moveTitle: "Contract a local carrier before the next peak",
      posture: "adapt",
      urgency: 2,
    },
  },
  reallocate_team: {
    tone: -1,
    headline: "{actor} moves the opening team back to the home rollout",
    changed: "Openings slip a quarter",
    chain: ["One opening team for two markets", "Home rollout takes priority", "New-market openings slip"],
    kpis: ["storesOpen", "homeMarketStrain"],
    delay: 1,
  },
  withhold_talent: {
    tone: -1,
    headline: "{actor} keeps experienced store managers at home",
    changed: "New stores open with untested managers",
    chain: ["Bonus depends on home sales", "Experienced managers stay", "New stores ramp more slowly"],
    kpis: ["revenueQ", "nps"],
    demand: -0.03,
  },
  escalate_to_board: {
    tone: -1,
    headline: "{actor} escalates home-market risk to the board",
    changed: "Board asks for a home-market impact review",
    chain: ["Home sales slip is attributed to the entry", "Board review", "Management time diverted"],
    kpis: ["homeMarketStrain"],
  },
  cap_budget: {
    tone: -1,
    headline: "{actor} caps the budget at the approved envelope",
    changed: "No further funding beyond the envelope",
    chain: ["Entry must fund itself from here", "No room for a second push", "Pace follows cash"],
    kpis: ["cash"],
  },
  approve_extension: {
    tone: 1,
    headline: "{actor} approves a further tranche",
    changed: "Cash +€2M",
    chain: ["Early numbers within the case", "Further tranche approved", "Room to press an advantage"],
    kpis: ["cash"],
    cash: 2_000_000,
    opportunity: {
      kind: "opportunity",
      title: "A further tranche is approved",
      description: "The owners release more capital while the numbers hold. It is easier to use now than to ask again later.",
      levers: ["capacity", "marketing"],
      action: { lever: "capacity", action: "open_stores", params: { n: 2 }, timing: "now" },
      moveTitle: "Use the new tranche for two more stores",
      posture: "attack",
      urgency: 1,
    },
  },
  support: {
    tone: 1,
    headline: "{actor} backs the plan as approved",
    changed: "Plan stays funded",
    chain: ["Numbers within the approved case", "No internal friction this quarter"],
    kpis: [],
  },
  ignore: {
    tone: 0,
    headline: "No visible reaction from {actor}",
    changed: "No change",
    chain: ["Entry stays below the attention threshold", "A reaction is postponed, not cancelled"],
    kpis: [],
  },
};

const NEUTRAL: Impact = { tone: 0, headline: "{actor} responds", changed: "No measurable change", chain: ["Effect unclear"], kpis: [] };

function impactOf(reactionType: string): Impact {
  return Object.hasOwn(IMPACT, reactionType) ? IMPACT[reactionType] : NEUTRAL;
}

/** Tone from the company's point of view; doing nothing means different things per actor type. */
function toneOf(reactionType: string, type: ActorDef["type"]): number {
  if (reactionType === "ignore") return type === "competitor" || type === "regulator" || type === "public" ? 1 : type === "customer" ? -1 : 0;
  return impactOf(reactionType).tone;
}

function fill(template: string, actor: string): string {
  return template.replaceAll("{actor}", actor);
}

// ---------------------------------------------------------------------------
// Who reacts this round, and with which options
// ---------------------------------------------------------------------------

const AGENT_BY_TYPE: Record<ActorDef["type"], { agentId: string; role: string }> = {
  competitor: { agentId: "competitor", role: "Competitor agent" },
  customer: { agentId: "customer_demand", role: "Customer & demand agent" },
  partner: { agentId: "channel_partners", role: "Partner agent" },
  regulator: { agentId: "regulator_public", role: "Regulator & public agent" },
  public: { agentId: "regulator_public", role: "Regulator & public agent" },
  internal: { agentId: "internal_stakeholders", role: "Internal stakeholder agent" },
  environment: { agentId: "environment", role: "Environment agent" },
};

interface ActorPlan {
  def: ActorDef;
  wave: number;
  agentId: string;
  role: string;
  options: ReactionOption[];
  /** Actor ids (or "player") whose action this actor reacts to. */
  reactsTo: string[];
}

interface RoundPlan {
  round: number;
  actors: ActorPlan[];
  surprise: SurpriseCandidate | null;
  surprises: SurpriseCandidate[];
}

function evidenceFor(def: ActorDef, action: ActionDef, ctx: GameContext): { evidence: Evidence[]; rationale: string } {
  const br = ctx.industry.baseRates.find((b) => b.reactionType === action.reactionType);
  if (br) {
    return {
      evidence: [{ kind: "data", ref: br.id, confidence: br.rate.confidence }, ...(br.evidence ?? [])],
      rationale: `${br.description} (base rate ${Math.round(br.rate.value * 100)}%).`,
    };
  }
  const want = def.incentives.value[0];
  return {
    evidence: [{ kind: "assumption", ref: `${def.id}-incentives`, confidence: "assumption", ...(want ? { note: want.text } : {}) }],
    rationale: want ? `Follows from what it wants: ${lower(want.text)}.` : action.description,
  };
}

function optionsFor(def: ActorDef, round: number, seed: string | number, move: Move, ctx: GameContext, healthy: boolean): ReactionOption[] {
  const menu = def.actionMenu.map((id) => ctx.industry.actionMenu.find((a) => a.id === id)).filter((a): a is ActionDef => Boolean(a));
  const active = menu.filter((a) => a.reactionType !== "ignore");
  const ignore = menu.find((a) => a.reactionType === "ignore");
  const start = active.length > 0 ? Math.floor((round - 1) / 2) % active.length : 0;
  const rotated = [...active.slice(start), ...active.slice(0, start)];
  const picked = [...rotated.slice(0, ignore ? 2 : 3), ...(ignore ? [ignore] : [])].slice(0, 3);
  const base = picked.length === 2 ? [0.6, 0.4] : [0.5, 0.3, 0.2];
  const raw = picked.map((a, i) => {
    const br = ctx.industry.baseRates.find((b) => b.reactionType === a.reactionType);
    let w = br ? br.rate.value : base[i] ?? 0.2;
    w += (unit(seed, def.id, round, i) - 0.5) * 0.12;
    // An attacking move draws sharper answers from competitors.
    if (move.posture === "attack" && def.type === "competitor" && toneOf(a.reactionType, def.type) < 0) w += 0.08;
    if (move.posture === "wait" && a.reactionType === "ignore") w += 0.1;
    // Internal stakeholders back a plan that is inside its case, and turn on it when cash runs low.
    if (def.type === "internal") {
      const tone = toneOf(a.reactionType, def.type);
      if (tone < 0) w *= healthy ? 0.55 : 1.5;
      if (a.reactionType === "support") w *= healthy ? 2.6 : 0.8;
    }
    return Math.max(0.06, w);
  });
  const total = raw.reduce((s, w) => s + w, 0);
  const shares = raw.map((w) => round2(w / total));
  shares[0] = round2(shares[0] + (1 - shares.reduce((s, w) => s + w, 0)));
  return picked.map((a, i) => {
    const { evidence, rationale } = evidenceFor(def, a, ctx);
    return {
      id: `${def.id}-r${round}-${a.id}`,
      actorId: def.id,
      title: cap(fill(impactOf(a.reactionType).headline, def.name)),
      description: a.description,
      action: a.id,
      reactionType: a.reactionType,
      likelihood: shares[i],
      effects: a.effects.map(({ range: _range, ...e }) => ({ ...e, path: e.path.replaceAll("$self", def.id).replaceAll("$company", ctx.company.meta.id), source: AGENT_BY_TYPE[def.type].agentId })),
      rationale,
      evidence,
      confidence: "assumption" as const,
      visibility: a.visibility,
    };
  });
}

function buildPlan(node: TreeNode, move: Move, ctx: GameContext): RoundPlan {
  const { industry, country, company } = ctx;
  const state = node.state;
  const round = state.meta.round + 1;
  const seed = state.meta.seed;
  const comps = industry.competitors;
  const segs = industry.customerSegments;
  const partners = industry.partnerTypes;
  const publics: ActorDef[] = [...country.stakeholders, ...industry.otherActors];
  const internals = company.stakeholders;
  const out: ActorPlan[] = [];
  const healthy = round === 1 || state.company.kpis.cash > company.entryDefaults.entryBudget.value * 0.4;
  const add = (def: ActorDef | undefined, wave: number, reactsTo: string[]) => {
    if (!def || out.some((a) => a.def.id === def.id)) return;
    const options = optionsFor(def, round, seed, move, ctx, healthy);
    if (options.length < 2) return;
    out.push({ def, wave, options, reactsTo, ...AGENT_BY_TYPE[def.type], ...(def.agentId ? { agentId: def.agentId } : {}) });
  };

  const compA = comps[(round - 1) % Math.max(1, Math.min(3, comps.length))];
  const partner = partners[(round - 1) % Math.max(1, partners.length)];
  add(compA, 1, ["player"]);
  add(partner, 1, ["player"]);
  const levers = new Set(move.actions.map((a) => a.lever));
  if (round % 3 === 0 || levers.has("people") || (levers.has("price") && round > 1)) {
    add(publics[Math.floor(round / 3) % Math.max(1, publics.length)], 1, ["player"]);
  }
  const seg = segs[(round - 1) % Math.max(1, segs.length)];
  add(seg, 2, compA ? [compA.id, "player"] : ["player"]);
  if (round >= 2 && comps.length > 1) add(comps[round % comps.length], 2, compA ? [compA.id] : ["player"]);
  const internal = internals[(round - 1) % Math.max(1, internals.length)];
  add(internal, 3, [compA?.id, seg?.id].filter((x): x is string => Boolean(x)));
  if (round >= 3 && internals.length > 1 && partner) add(internals[round % internals.length], 3, [partner.id]);

  const seasonId = industry.seasonCalendar.find((s) => s.quarter === (((state.meta.startQuarter - 1 + round) % 4) + 1))?.seasonId;
  const surprises: SurpriseCandidate[] = industry.surprises
    .filter((s) => !s.seasons || (seasonId !== undefined && s.seasons.includes(seasonId)))
    .map((s) => ({ id: `s-${s.id}`, title: s.title, description: s.description, category: s.category, likelihood: s.chancePerRound.value, effects: s.effects, source: "list" as const, surpriseId: s.id }));
  // Keyed by the decision point, not by the move: the same surprise meets every decision tried here (U6).
  const roll = unit(seed, node.id, round, "surprise");
  const surprise = surprises.length > 0 && roll < 0.55 ? surprises[Math.floor(roll * 97) % surprises.length] : null;
  return { round, actors: out, surprise, surprises };
}

// ---------------------------------------------------------------------------
// Stand-in state model: apply a move, then advance one quarter
// ---------------------------------------------------------------------------

interface Mods {
  demand: number;
  cost: number;
  gm: number;
  awareness: number;
  cash: number;
  delay: number;
}

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/** Applies a permanent numeric effect by dotted path. Anything else is ignored (the real engine whitelists paths). */
function applyEffectLite(state: WorldState, e: Effect): boolean {
  if (typeof e.value !== "number" || e.durationRounds !== undefined) return false;
  const parts = e.path.split(".");
  if (parts.some((p) => FORBIDDEN_KEYS.has(p))) return false;
  let target: unknown = state;
  for (const key of parts.slice(0, -1)) {
    if (typeof target !== "object" || target === null || !Object.hasOwn(target, key)) return false;
    target = (target as Record<string, unknown>)[key];
  }
  const last = parts[parts.length - 1];
  if (typeof target !== "object" || target === null) return false;
  const obj = target as Record<string, unknown>;
  const cur = obj[last];
  if (typeof cur !== "number") return false;
  if (e.op === "add") obj[last] = cur + e.value;
  else if (e.op === "mul") obj[last] = cur * e.value;
  else if (e.op === "set") obj[last] = e.value;
  else return false;
  return true;
}

function numOf(a: LeverAction, key: string): number | undefined {
  const v = a.params[key];
  return typeof v === "number" ? v : undefined;
}

function strOf(a: LeverAction, key: string): string | undefined {
  const v = a.params[key];
  return typeof v === "string" ? v : undefined;
}

function reschedule(pipeline: PipelineEntry[], fromRound: number, pace: number): PipelineEntry[] {
  const flat = pipeline.flatMap((p) => Array.from({ length: p.stores }, () => p)).sort((a, b) => a.opensRound - b.opensRound);
  const first = flat[0] ? Math.max(fromRound, flat[0].opensRound) : fromRound;
  const grouped = new Map<string, PipelineEntry>();
  flat.forEach((p, i) => {
    const opensRound = first + Math.floor(i / Math.max(1, pace));
    const key = `${p.city}|${opensRound}`;
    const g = grouped.get(key);
    if (g) g.stores += 1;
    else grouped.set(key, { ...p, id: `pl-${p.city}-${opensRound}`, stores: 1, opensRound });
  });
  return [...grouped.values()];
}

/** Mutates `s` (a clone). Stand-in for the engine's `applyMove`. */
function applyMoveLite(s: WorldState, move: Move, ctx: GameContext): string[] {
  const { industry, country } = ctx;
  const L = industry.levers;
  const notes: string[] = [];
  const round = s.meta.round;
  let nStores = 0;
  let cities: string[] | undefined;
  let pace: number | undefined;
  for (const a of move.actions) {
    const amount = numOf(a, "amount");
    switch (`${a.lever}.${a.action}`) {
      case "partnership.set_entry_mode": {
        const mode = industry.entryModes.find((m) => m.id === strOf(a, "mode"));
        if (!mode) break;
        s.company.strategy.entryMode = mode.id;
        for (const ch of mode.defaultChannels ?? []) if (!s.company.strategy.channels.includes(ch)) s.company.strategy.channels.push(ch);
        if (mode.upfrontCost) s.company.operating.acquisitionsQ += mode.upfrontCost.value;
        if (mode.storesAcquired) {
          s.company.pipeline.push({ id: `pl-acquired-${round}`, city: country.cities[0]?.id ?? "city", stores: mode.storesAcquired.value, decidedRound: round, opensRound: round + Math.max(1, Math.round(mode.leadTimeQ.value) - 1), capexPerStore: 0, sourceMoveId: move.id, acquired: true });
        }
        break;
      }
      case "capacity.open_stores":
        nStores += numOf(a, "n") ?? (amount !== undefined && amount <= 40 ? Math.round(amount) : 2);
        break;
      case "location.select_cities": {
        const v = a.params.cities;
        if (Array.isArray(v) && v.length > 0) cities = v.filter((id) => country.cities.some((c) => c.id === id));
        break;
      }
      case "price.set_index": {
        const idx = numOf(a, "priceIndex");
        if (idx !== undefined) s.company.kpis.priceIndex = clamp(idx, 0.6, 1.4);
        const pos = strOf(a, "positioning");
        if (pos) s.company.strategy.positioning = pos;
        break;
      }
      case "price.adjust_price": {
        const delta = numOf(a, "deltaPct") ?? (amount !== undefined && amount <= 30 ? (/rais|premium|increase|higher/i.test(strOf(a, "note") ?? "") ? amount : -amount) : -2);
        s.company.kpis.priceIndex = clamp(s.company.kpis.priceIndex * (1 + delta / 100), 0.6, 1.4);
        notes.push(`Price index ${delta > 0 ? "+" : "−"}${Math.abs(delta)}%`);
        break;
      }
      case "channel.enable": {
        const ch = strOf(a, "channel") ?? (/b2b|workshop/i.test(strOf(a, "note") ?? "") ? "b2b" : /click/i.test(strOf(a, "note") ?? "") ? "click_collect" : "ecommerce");
        if (["stores", "ecommerce", "click_collect", "b2b", "marketplace"].includes(ch) && !s.company.strategy.channels.includes(ch as (typeof s.company.strategy.channels)[number])) {
          s.company.strategy.channels.push(ch as (typeof s.company.strategy.channels)[number]);
          notes.push(`Channel added: ${ch.replace("_", " ")}`);
        }
        break;
      }
      case "finance.set_budget": {
        const envelope = numOf(a, "capexEnvelope");
        if (envelope !== undefined && round === 0) s.company.kpis.cash = envelope;
        else if (amount !== undefined) s.company.operating.financingQ += amount >= 10_000 ? amount : amount * 1_000_000;
        break;
      }
      case "finance.agree_gates":
        s.company.flags = [...(s.company.flags ?? []).filter((f) => f !== "capex_frozen"), "gates_agreed"];
        notes.push("Funding gates agreed with finance");
        break;
      case "timing.set_pace":
        pace = numOf(a, "storesPerQuarter");
        break;
      case "timing.delay":
      case "timing.adjust_timing": {
        const q = numOf(a, "quarters") ?? 1;
        const faster = /accelerat|faster/i.test(strOf(a, "note") ?? "");
        s.company.pipeline = s.company.pipeline.map((p) => ({ ...p, opensRound: Math.max(round + 1, p.opensRound + (faster ? -1 : q)) }));
        notes.push(faster ? "Openings pulled forward" : `Openings delayed ${q} quarter${q === 1 ? "" : "s"}`);
        break;
      }
      case "marketing.set_spend": {
        const spend = numOf(a, "marketingQ") ?? (amount !== undefined ? (amount >= 10_000 ? amount : amount * 100_000) : 400_000);
        s.company.operating.marketingQ = spend;
        notes.push(`Marketing set to ${money(spend, industry.currency)} a quarter`);
        break;
      }
      case "assortment.add_service":
        s.company.operating.demandMult *= 1.04;
        s.company.operating.privateLabelPct = Math.min(industry.margin.maxPrivateLabelPct.value, s.company.operating.privateLabelPct + 1);
        notes.push("Service bays planned in every store");
        break;
      case "assortment.push_private_label":
        s.company.operating.privateLabelPct = Math.min(industry.margin.maxPrivateLabelPct.value, s.company.operating.privateLabelPct + 2);
        notes.push("Offer moved toward private label");
        break;
      case "partnership.negotiate":
        s.company.operating.costMult *= 0.98;
        notes.push("Lease and supply terms renegotiated");
        break;
      case "operations.adjust_logistics":
        s.company.operating.logisticsCapacityStores += 12;
        s.company.operating.serviceLevel = Math.min(1.05, s.company.operating.serviceLevel + 0.03);
        notes.push("Logistics capacity extended");
        break;
      case "people.hire":
        s.company.operating.serviceLevel = Math.min(1.05, s.company.operating.serviceLevel + 0.02);
        break;
      case "exit.scale_back":
        s.company.pipeline = [];
        notes.push("Openings not yet under construction are paused");
        break;
      default:
        break;
    }
  }
  if (nStores > 0) {
    const mode = industry.entryModes.find((m) => m.id === s.company.strategy.entryMode);
    const lead = Math.max(1, Math.round(mode?.leadTimeQ.value ?? L.openingLeadTimeQ.value));
    const target = cities && cities.length > 0 ? cities : [...new Set([...s.company.pipeline.map((p) => p.city), ...s.company.footprint.map((f) => f.city)])];
    const where = target.length > 0 ? target : [country.cities[0]?.id ?? "city"];
    const perQ = Math.max(1, pace ?? 2);
    const lastQueued = s.company.pipeline.reduce((m, p) => Math.max(m, p.opensRound), round + lead - 2);
    const firstOpen = Math.max(round + lead - 1, s.company.pipeline.length > 0 ? lastQueued + 1 : round + lead - 1);
    for (let i = 0; i < nStores; i++) {
      const city = where[i % where.length];
      const opensRound = firstOpen + Math.floor(i / perQ);
      const existing = s.company.pipeline.find((p) => p.city === city && p.opensRound === opensRound && !p.acquired);
      if (existing) existing.stores += 1;
      else s.company.pipeline.push({ id: `pl-${city}-${opensRound}-${round}`, city, stores: 1, decidedRound: round, opensRound, capexPerStore: L.capexPerStore.value * (mode?.capexMult.value ?? 1), sourceMoveId: move.id, earliestOpensRound: round + lead - 1 });
    }
    notes.push(`${nStores} store${nStores === 1 ? "" : "s"} added to the pipeline`);
  } else if (pace !== undefined && s.company.pipeline.length > 0) {
    s.company.pipeline = reschedule(s.company.pipeline, round + 1, pace);
    notes.push(`Rollout pace set to ${pace} per quarter`);
  }
  if (!s.company.strategy.activeMoves.some((m) => m.id === move.id)) s.company.strategy.activeMoves = [...s.company.strategy.activeMoves, move];
  return notes;
}

function advance(prev: WorldState, move: Move, ctx: GameContext, mods: Mods, effects: Effect[]): { state: WorldState; notes: string[]; opened: { city: string; stores: number }[] } {
  const { industry, country, company } = ctx;
  const L = industry.levers;
  const s = structuredClone(prev);
  const notes = applyMoveLite(s, move, ctx);
  for (const e of effects) applyEffectLite(s, e);

  const round = prev.meta.round + 1;
  s.meta.round = round;
  s.meta.quarterLabel = quarterLabel(s.meta.startYear, s.meta.startQuarter, round);
  const calendarQ = ((s.meta.startQuarter - 1 + round) % 4) + 1;
  const seasonEntry = industry.seasonCalendar.find((x) => x.quarter === calendarQ);
  const season = seasonEntry?.seasonFactor.value ?? 1;
  if (seasonEntry) s.environment.season = seasonEntry.seasonId;
  s.market.seasonFactor = season;

  // Stores due this quarter open, unless the world delays them (U7: lead times).
  const opened: { city: string; stores: number }[] = [];
  const frozen = mods.delay > 0;
  let capex = 0;
  let idleCost = 0;
  const stillPending: PipelineEntry[] = [];
  for (const p of s.company.pipeline) {
    // Signed leases and hired staff are paid while a finished store stays shut.
    if (p.opensRound <= round && frozen) idleCost += p.stores * (L.opexPerStoreQ.value + L.staffPerStore.value * L.staffCostPerHeadQ.value);
    if (p.opensRound <= round && !frozen) {
      capex += p.stores * p.capexPerStore;
      const fp = s.company.footprint.find((f) => f.city === p.city && f.openedRound === round);
      if (fp) fp.stores += p.stores;
      else s.company.footprint.push({ city: p.city, stores: p.stores, openedRound: round });
      const o = opened.find((x) => x.city === p.city);
      if (o) o.stores += p.stores;
      else opened.push({ city: p.city, stores: p.stores });
    } else {
      stillPending.push(p.opensRound <= round ? { ...p, opensRound: round + mods.delay } : frozen ? { ...p, opensRound: p.opensRound + mods.delay } : p);
    }
  }
  s.company.pipeline = stillPending;

  const k = s.company.kpis;
  const op = s.company.operating;
  const mode = industry.entryModes.find((m) => m.id === s.company.strategy.entryMode);
  const positioning = industry.positioningPresets.find((p) => p.id === s.company.strategy.positioning);
  const channels = s.company.strategy.channels;
  const entered = s.company.strategy.entryMode !== "" || s.company.footprint.length > 0 || s.company.pipeline.length > 0;
  const leader = industry.competitors[0];
  const leaderPrice = leader ? s.actors[leader.id]?.kpis.priceIndex ?? 1 : 1;
  const priceEffect = clamp(Math.pow(leaderPrice / Math.max(0.5, k.priceIndex), L.priceElasticity.value), 0.6, 1.5);
  const awarenessEffect = industry.awareness.effectMin.value + (industry.awareness.effectMax.value - industry.awareness.effectMin.value) * k.awareness;
  const ramp = L.rampCurve.value;
  const revShare = (mode?.revenueSharePct.value ?? 100) / 100;
  const storesOpen = s.company.footprint.reduce((sum, f) => sum + f.stores, 0);
  const rampUnits = s.company.footprint.reduce((sum, f) => sum + f.stores * (ramp[Math.min(round - f.openedRound, ramp.length - 1)] ?? 1), 0);
  const demand = op.demandMult * mods.demand * op.serviceLevel;
  const storeRevenue = rampUnits * L.matureRevenuePerStoreQ.value * season * priceEffect * awarenessEffect * demand * revShare;
  const hasOnline = channels.includes("ecommerce") || channels.includes("click_collect");
  const online = hasOnline ? (industry.online.baseRevenueQ.value * Math.min(1.6, 0.5 * round) * awarenessEffect * mods.demand + storeRevenue * industry.online.shareParam.value) * (channels.includes("click_collect") ? industry.online.clickCollectUplift.value : 1) : 0;
  const b2b = channels.includes("b2b") ? storesOpen * industry.b2b.revenuePerStoreQ.value * Math.min(1, round / industry.b2b.rampQuarters.value) * mods.demand : 0;
  const revenue = storeRevenue + online + b2b;
  const marketingPct = Number(s.company.assumptions.find((a) => a.id === "as-marketing")?.value ?? company.entryDefaults.marketingPctOfRevenue.value);
  const marketing = entered ? Math.max(op.marketingQ, revenue * (marketingPct / 100), 150_000) : 0;
  const staff = entered ? storesOpen * L.staffPerStore.value + L.hqStaff.value : 0;
  const opex = entered ? (storesOpen * L.opexPerStoreQ.value + L.countryHqFixedCostQ.value + staff * L.staffCostPerHeadQ.value * op.wageMult) * op.costMult * mods.cost + marketing + op.extraCostsQ + idleCost : 0;
  const gmPct = industry.margin.baseGmPct.value + (mode?.gmDeltaPct.value ?? 0) + (positioning?.gmDeltaPct.value ?? 0) + op.privateLabelPct - op.termsSqueezePct + mods.gm - Math.max(0, ((leader?.priceIndex.value ?? 1) - leaderPrice) * 100 * industry.margin.priceCutGmSensitivity.value * 0.25);
  const ebit = revenue * (gmPct / 100) - opex;
  const oneOff = op.acquisitionsQ;
  k.cash = Math.round(k.cash + ebit - capex - oneOff + op.financingQ + mods.cash);
  op.acquisitionsQ = 0;
  op.financingQ = 0;
  // A campaign is a one-quarter push unless it is set again.
  const campaign = op.marketingQ;
  op.marketingQ = 0;

  k.storesOpen = storesOpen;
  k.storesPipeline = s.company.pipeline.reduce((sum, p) => sum + p.stores, 0);
  k.revenueQ = Math.round(revenue);
  k.onlineRevenueQ = Math.round(online);
  k.b2bRevenueQ = Math.round(b2b);
  k.grossMarginPct = round2(gmPct);
  k.opexQ = Math.round(opex);
  k.ebitQ = Math.round(ebit);
  k.capexThisQ = Math.round(capex + oneOff);
  k.capexCommitted = Math.round(s.company.pipeline.reduce((sum, p) => sum + p.stores * p.capexPerStore, 0));
  k.staff = staff;
  k.awareness = Math.round(clamp(k.awareness * (1 - industry.awareness.decayPerQ.value) + industry.awareness.maxGainPerQ.value * (1 - Math.exp(-Math.max(marketing, campaign) / industry.awareness.saturationSpendQ.value)) + mods.awareness, 0, 1) * 1000) / 1000;
  k.nps = Math.round(clamp(k.nps + (op.serviceLevel - 1) * 40 + (mods.demand - 1) * 20 + (storesOpen > 0 ? 0.6 : 0), -100, 100));
  const marketQ = Math.max(1, s.market.sizeQ * season);
  k.marketSharePct = round2((revenue / marketQ) * 100);
  const load = prev.company.operating.managementLoad;
  const openingLoad = opened.reduce((sum, o) => sum + o.stores, 0) * industry.model.managementLoad.perStoreOpening.value;
  op.managementLoad = load;
  k.homeMarketStrain = round2((company.internalPriorities.reduce((sum, p) => sum + p.managementLoad.value, 0) + (entered ? mode?.managementLoad.value ?? industry.model.managementLoad.entryBase.value : 0) + openingLoad + Math.min(3, s.company.strategy.activeMoves.length - 1) * industry.model.managementLoad.perActiveMove.value * 0.5) / company.management.bandwidth.value);

  // Market shares: the entrant's share comes out of everyone else proportionally.
  const others = Object.entries(s.market.shares).filter(([id]) => id !== company.meta.id);
  const othersTotal = others.reduce((sum, [, v]) => sum + v, 0) || 1;
  const mine = Math.min(60, k.marketSharePct);
  for (const [id, v] of others) s.market.shares[id] = round2((v / othersTotal) * (100 - mine));
  s.market.shares[company.meta.id] = mine;

  for (const o of opened) notes.push(`${o.stores} store${o.stores === 1 ? "" : "s"} opened in ${country.cities.find((c) => c.id === o.city)?.name ?? o.city}`);
  return { state: s, notes, opened };
}

const NO_MODS: Mods = { demand: 1, cost: 1, gm: 0, awareness: 0, cash: 0, delay: 0 };

function modsFrom(reactionTypes: string[], temporary: Effect[]): Mods {
  const m: Mods = { ...NO_MODS };
  for (const t of reactionTypes) {
    const i = impactOf(t);
    m.demand *= 1 + (i.demand ?? 0);
    m.cost *= 1 + (i.cost ?? 0);
    m.gm += i.gm ?? 0;
    m.awareness += i.awareness ?? 0;
    m.cash += i.cash ?? 0;
    m.delay = Math.max(m.delay, i.delay ?? 0);
  }
  for (const e of temporary) {
    if (e.durationRounds === undefined || typeof e.value !== "number" || e.op !== "mul") continue;
    if (e.path === "company.operating.demandMult") m.demand *= e.value;
    if (e.path === "company.operating.costMult") m.cost *= e.value;
  }
  return m;
}

// ---------------------------------------------------------------------------
// Worlds
// ---------------------------------------------------------------------------

type Picks = Map<string, ReactionOption>;

function pickBy(plan: RoundPlan, score: (o: ReactionOption, a: ActorPlan, i: number) => number): Picks {
  const picks: Picks = new Map();
  for (const a of plan.actors) {
    let best = a.options[0];
    let bestScore = -Infinity;
    a.options.forEach((o, i) => {
      const sc = score(o, a, i);
      if (sc > bestScore) {
        best = o;
        bestScore = sc;
      }
    });
    picks.set(a.def.id, best);
  }
  return picks;
}

function signature(picks: Picks): string {
  return [...picks.values()].map((o) => o.id).join("|");
}

/** Makes `picks` differ from every signature in `seen` by moving one actor to its next option. */
function distinct(plan: RoundPlan, picks: Picks, seen: Set<string>, prefer: (o: ReactionOption, a: ActorPlan) => number): Picks {
  if (!seen.has(signature(picks))) return picks;
  for (const a of plan.actors) {
    const current = picks.get(a.def.id);
    const alternatives = a.options.filter((o) => o.id !== current?.id).sort((x, y) => prefer(y, a) - prefer(x, a));
    for (const alt of alternatives) {
      const next: Picks = new Map(picks);
      next.set(a.def.id, alt);
      if (!seen.has(signature(next))) return next;
    }
  }
  return picks;
}

const KIND_WEIGHT: Record<FutureWorld["kind"], number> = { baseline: 1.25, critical_risk: 0.6, discovery: 0.75, other: 0.4 };

function jointWeight(picks: Picks, kind: FutureWorld["kind"]): number {
  let joint = 1;
  for (const o of picks.values()) joint *= o.likelihood;
  return Math.sqrt(joint) * KIND_WEIGHT[kind];
}

function plausibilityOf(share: number): FutureWorld["plausibility"] {
  return share >= 0.3 ? "high" : share >= 0.1 ? "medium" : "low";
}

const PREVIEW_KEYS: KpiKey[] = ["revenueQ", "ebitQ", "grossMarginPct", "cash", "marketSharePct", "awareness", "storesOpen"];

function toReaction(o: ReactionOption, a: ActorPlan): ActorReaction {
  return {
    actorId: o.actorId,
    actorName: a.def.name,
    wave: a.wave,
    optionId: o.id,
    action: o.action,
    reactionType: o.reactionType,
    title: o.title,
    description: o.description,
    effects: o.effects,
    rationale: o.rationale,
    evidence: o.evidence,
    visibility: o.visibility,
  };
}

function mechanismId(reactionType: string): string {
  return `m-${reactionType.replaceAll("_", "-")}`;
}

function buildWorld(
  node: TreeNode,
  move: Move,
  ctx: GameContext,
  plan: RoundPlan,
  picks: Picks,
  kind: FutureWorld["kind"],
  share: number,
  idSuffix: string,
  withSurprise: boolean,
  mechanismIds: Set<string>,
  usedTitles: Set<string>,
): FutureWorld {
  const cur = ctx.industry.currency;
  const ordered = plan.actors.map((a) => ({ a, o: picks.get(a.def.id) ?? a.options[0] }));
  const surprise = withSurprise ? plan.surprise : null;
  const effects: Effect[] = [...ordered.flatMap(({ o }) => o.effects), ...(surprise?.effects ?? [])];
  const mods = modsFrom(ordered.map(({ o }) => o.reactionType), effects);
  const { state: next, opened } = advance(node.state, move, ctx, mods, effects);
  const k = next.company.kpis;
  const kpiPreview: Partial<Kpis> = {};
  for (const key of PREVIEW_KEYS) kpiPreview[key] = k[key];

  const byWeight = [...ordered].sort((x, y) => Math.abs(toneOf(y.o.reactionType, y.a.def.type)) * 2 - y.a.wave * 0.1 - (Math.abs(toneOf(x.o.reactionType, x.a.def.type)) * 2 - x.a.wave * 0.1));
  const wanted = kind === "critical_risk" ? -1 : kind === "discovery" ? 1 : 0;
  const lead = (wanted !== 0 ? byWeight.find(({ o, a }) => toneOf(o.reactionType, a.def.type) === wanted) : undefined) ?? byWeight[0] ?? ordered[0];
  const second = byWeight.find((x) => x !== lead && (wanted === 0 || toneOf(x.o.reactionType, x.a.def.type) === wanted)) ?? byWeight.find((x) => x !== lead);
  const candidates = [
    ...(surprise && kind === "critical_risk" ? [`${lead.o.title}; ${lower(surprise.title)}`] : []),
    ...byWeight.filter((x) => x !== lead && x !== second).map((x) => `${lead.o.title}; ${x.o.title}`),
  ];
  const preferred = surprise && kind === "critical_risk" ? candidates[0] : second ? `${lead.o.title}; ${second.o.title}` : lead.o.title;
  const title = [preferred, ...candidates].find((t) => !usedTitles.has(t)) ?? preferred;
  usedTitles.add(title);

  const sentences = ordered.map(({ o }) => `${o.title}.`);
  const outcome =
    k.storesOpen > 0
      ? `${k.storesOpen} store${k.storesOpen === 1 ? "" : "s"} trade${k.storesOpen === 1 ? "s" : ""} at ${money(k.revenueQ, cur)} for the quarter and cash ends at ${money(k.cash, cur)}.`
      : `No stores are open yet; cash ends the quarter at ${money(k.cash, cur)}.`;
  const delayed = mods.delay > 0 ? " Openings due this quarter slip to the next one." : opened.length > 0 ? "" : "";
  const narrative = `${sentences.slice(0, 4).join(" ")}${surprise ? ` ${surprise.title}: ${lower(surprise.description)}` : ""}${delayed} ${outcome}`;

  const causalTimeline: FutureWorld["causalTimeline"] = [
    { id: `cs-${plan.round}-${idSuffix}-0`, order: 0, round: plan.round, wave: 0, actorId: "player", action: move.title, why: move.rationale || "The committed move becomes visible to the market.", changed: move.actions.length > 0 ? [`${move.actions.length} lever action${move.actions.length === 1 ? "" : "s"} applied`] : ["Plan unchanged"], eventIds: [], evidence: [] },
    ...ordered.map(({ a, o }, i) => ({
      id: `cs-${plan.round}-${idSuffix}-${i + 1}`,
      order: i + 1,
      round: plan.round,
      wave: a.wave,
      actorId: a.def.id,
      action: o.title,
      why: o.rationale,
      changed: [fill(impactOf(o.reactionType).changed, a.def.name)],
      effects: o.effects,
      eventIds: [`ev-${plan.round}-${a.def.id}`],
      evidence: o.evidence,
    })),
    ...(surprise
      ? [{ id: `cs-${plan.round}-${idSuffix}-s`, order: ordered.length + 1, round: plan.round, wave: 3, actorId: "surprise", action: surprise.title, why: surprise.description, changed: surprise.effects.map((e) => e.reason), effects: surprise.effects, eventIds: [`ev-${plan.round}-surprise`], evidence: [{ kind: "data" as const, ref: surprise.surpriseId ?? surprise.id, confidence: "assumption" as const }] }]
      : []),
    {
      id: `cs-${plan.round}-${idSuffix}-m`,
      order: ordered.length + 2,
      round: plan.round,
      wave: 3,
      actorId: "model",
      action: "State model recomputes the quarter",
      why: "Derived figures follow from the formulas, not from the agents.",
      changed: [`Revenue ${money(k.revenueQ, cur)}`, `EBIT ${money(k.ebitQ, cur)}`, `Cash ${money(k.cash, cur)}`, ...(opened.length > 0 ? [`${opened.reduce((s, o) => s + o.stores, 0)} stores opened`] : []), ...(mods.delay > 0 ? ["Openings slipped one quarter"] : [])],
      eventIds: [],
      evidence: [],
    },
  ];

  const hints = ordered.flatMap(({ o }) => (impactOf(o.reactionType).opportunity ? [impactOf(o.reactionType).opportunity!.title] : []));
  const base = k.revenueQ > 0 ? k.revenueQ : Math.abs(k.cash);
  const distKpi: KpiKey = k.revenueQ > 0 ? "revenueQ" : "cash";
  const spread = kind === "critical_risk" ? [0.44, 0.41, 0.15] : kind === "discovery" ? [0.12, 0.43, 0.45] : [0.2, 0.58, 0.22];
  const distribution: KpiDistribution[] = [
    {
      kpi: distKpi,
      bands: [
        { label: `below ${money(base * 0.9, cur)}`, share: spread[0], max: base * 0.9 },
        { label: `${money(base * 0.9, cur)} to ${money(base * 1.1, cur)}`, share: spread[1], min: base * 0.9, max: base * 1.1 },
        { label: `above ${money(base * 1.1, cur)}`, share: spread[2], min: base * 1.1 },
      ],
    },
  ];

  return {
    id: `w-${plan.round}-${hash(`${node.id}|${move.id}`)}-${idSuffix}`,
    kind,
    title,
    narrative,
    simShare: share,
    plausibility: plausibilityOf(share),
    estimatedLikelihood: round2(clamp(share * 0.85 + 0.03, 0.01, 0.95)),
    trajectoryIds: Array.from({ length: Math.max(1, Math.min(6, Math.round(share * 12))) }, (_, i) => `t-${String(h32(node.id, move.id, idSuffix, i) % 300).padStart(3, "0")}`),
    effects,
    reactions: ordered.map(({ a, o }) => toReaction(o, a)),
    causalTimeline,
    mechanismIds: [...new Set(ordered.map(({ o }) => mechanismId(o.reactionType)).filter((id) => mechanismIds.has(id))), ...(mechanismIds.has("m-cross-cell") && kind !== "discovery" ? ["m-cross-cell"] : [])],
    kpiPreview,
    distribution,
    rationale: [...new Map(ordered.flatMap(({ o }) => o.evidence).map((e) => [`${e.kind}|${e.ref}`, e])).values()].slice(0, 5),
    newOpportunityHints: [...new Set(hints)].slice(0, 3),
    isCriticalRisk: kind === "critical_risk",
    ...(surprise ? { surpriseIds: [surprise.id] } : {}),
    assumptions: [
      {
        id: `as-w-${plan.round}-${idSuffix}`,
        text: `${lead.a.def.name} behaves as its incentives suggest; its real response is not known.`,
        confidence: "assumption",
        provenance: "assumption",
        owner: lead.a.agentId,
        createdRound: plan.round,
      },
    ],
  };
}

function buildMechanisms(node: TreeNode, move: Move, ctx: GameContext, plan: RoundPlan): Mechanism[] {
  const leader = ctx.industry.competitors[0];
  const moveShort = move.title.length > 44 ? `${move.title.slice(0, 43)}…` : move.title;
  const ranked = plan.actors
    .flatMap((a) => a.options.map((o) => ({ a, o, tone: toneOf(o.reactionType, a.def.type) })))
    .filter((x) => x.o.reactionType !== "ignore" && x.o.reactionType !== "support")
    .sort((x, y) => Math.abs(y.tone) * y.o.likelihood - Math.abs(x.tone) * x.o.likelihood);
  const seen = new Set<string>();
  const out: Mechanism[] = [];
  for (const { a, o, tone } of ranked) {
    const id = mechanismId(o.reactionType);
    if (seen.has(id) || out.length >= 3) continue;
    seen.add(id);
    const impact = impactOf(o.reactionType);
    const m: Mechanism = {
      id,
      title: `${fill(impact.headline, a.def.name)}: ${lower(impact.chain[impact.chain.length - 1])}`,
      chain: [moveShort, cap(fill(impact.headline, a.def.name)), ...impact.chain],
      frequency: round2(clamp(o.likelihood * (0.82 + unit(node.id, move.id, id) * 0.3), 0.05, 0.95)),
      affectedKpis: impact.kpis,
      evidence: o.evidence,
      kind: tone > 0 ? "opportunity" : tone < 0 ? "risk" : "dependency",
      description: o.rationale,
    };
    if (o.reactionType === "price_match" && leader) {
      m.kind = "tipping_point";
      m.thresholds = [{ metric: `actors.${leader.id}.kpis.priceIndex`, value: 0.94, direction: "below", description: `Below 0.94 the entrant's price advantage over ${leader.name} is gone.` }];
    }
    out.push(m);
  }
  // One chain that crosses the cells: outside reaction → customers → inside the company (U3).
  const w1 = plan.actors.find((a) => a.wave === 1);
  const w2 = plan.actors.find((a) => a.wave === 2);
  const w3 = plan.actors.find((a) => a.wave === 3);
  if (w1 && w2 && w3) {
    const neg = (a: ActorPlan) => [...a.options].sort((x, y) => toneOf(x.reactionType, a.def.type) - toneOf(y.reactionType, a.def.type))[0];
    const [o1, o2, o3] = [neg(w1), neg(w2), neg(w3)];
    out.push({
      id: "m-cross-cell",
      title: "An outside reaction becomes an inside problem",
      chain: [o1.title, o2.title, o3.title, "Pace of the entry is decided by finance, not the market"],
      frequency: round2(clamp(Math.sqrt(o1.likelihood * o2.likelihood * o3.likelihood) * 0.9, 0.04, 0.6)),
      affectedKpis: ["cash", "storesOpen", "homeMarketStrain"],
      evidence: [...o1.evidence.slice(0, 1), ...o3.evidence.slice(0, 1)],
      kind: "interaction",
      description: "External pressure reaches the company through its own stakeholders before it shows in sales.",
    });
  }
  return out;
}

function distinctWorlds(node: TreeNode, move: Move, ctx: GameContext, plan: RoundPlan, resample: number): { worlds: FutureWorld[]; mechanisms: Mechanism[] } {
  const mechanisms = buildMechanisms(node, move, ctx, plan);
  const mechanismIds = new Set(mechanisms.map((m) => m.id));
  const tone = (o: ReactionOption, a: ActorPlan) => toneOf(o.reactionType, a.def.type);
  const baseline = pickBy(plan, (o) => o.likelihood);
  const seen = new Set([signature(baseline)]);
  const risk = distinct(plan, pickBy(plan, (o, a) => -tone(o, a) * 10 + o.likelihood), seen, (o, a) => -tone(o, a));
  seen.add(signature(risk));
  const discovery = distinct(plan, pickBy(plan, (o, a) => tone(o, a) * 10 - Math.abs(o.likelihood - 0.3)), seen, (o, a) => tone(o, a));
  seen.add(signature(discovery));

  const weights = { baseline: jointWeight(baseline, "baseline"), critical_risk: jointWeight(risk, "critical_risk"), discovery: jointWeight(discovery, "discovery") };
  const total = weights.baseline + weights.critical_risk + weights.discovery || 1;
  // Cluster share: half from the joint likelihood of the picks, half from a typical mix, so no world vanishes.
  const share = (kind: "baseline" | "critical_risk" | "discovery", typical: number) => round2((weights[kind] / total) * 0.4 + typical * 0.5 + (unit(node.id, move.id, kind) - 0.5) * 0.04);
  const usedTitles = new Set<string>();
  const firstThree = [
    buildWorld(node, move, ctx, plan, baseline, "baseline", share("baseline", 0.44), "baseline", false, mechanismIds, usedTitles),
    buildWorld(node, move, ctx, plan, risk, "critical_risk", share("critical_risk", 0.16), "risk", true, mechanismIds, usedTitles),
    buildWorld(node, move, ctx, plan, discovery, "discovery", share("discovery", 0.2), "discovery", false, mechanismIds, usedTitles),
  ];
  if (resample === 0) return { mechanisms, worlds: firstThree };
  // "Generate more futures": further combinations of the same reaction options.
  const worlds: FutureWorld[] = [];
  for (let j = 0; j < 2; j++) {
    const mixed = distinct(
      plan,
      pickBy(plan, (o, a, i) => (j === 0 ? (a.wave === 1 ? -tone(o, a) : tone(o, a)) * 10 : (a.wave === 1 ? tone(o, a) : -tone(o, a)) * 10) + unit(node.id, move.id, resample, j, i)),
      seen,
      (o) => unit(o.id, resample, j),
    );
    seen.add(signature(mixed));
    const share = round2(clamp((0.05 + unit(node.id, move.id, resample, j) * 0.03) / resample, 0.01, 0.09));
    const negatives = [...mixed.entries()].filter(([id, o]) => toneOf(o.reactionType, plan.actors.find((a) => a.def.id === id)?.def.type ?? "public") < 0).length;
    const kind: FutureWorld["kind"] = negatives >= Math.ceil(mixed.size * 0.6) ? "critical_risk" : negatives <= 1 ? "discovery" : "other";
    worlds.push(buildWorld(node, move, ctx, plan, mixed, kind, share, `r${resample}${j === 0 ? "a" : "b"}`, kind === "critical_risk" && j === 1, mechanismIds, usedTitles));
  }
  return { worlds, mechanisms };
}

export function fakeRunRound(node: TreeNode, move: Move, ctx: GameContext, resample = 0): RoundResult {
  const state = node.state;
  const plan = buildPlan(node, move, ctx);
  const round = plan.round;
  const { worlds, mechanisms } = distinctWorlds(node, move, ctx, plan, resample);
  // The statistics describe the whole sample, so they always rest on the first selection.
  const first = resample === 0 ? worlds : distinctWorlds(node, move, ctx, plan, 0).worlds;

  const waves = [1, 2, 3].map((wave) => ({
    wave,
    entries: plan.actors
      .filter((a) => a.wave === wave)
      .map((a) => ({
        actorId: a.def.id,
        agentId: a.agentId,
        group: a.def.group,
        wave,
        options: a.options,
        observed: a.def.visibility === "internal" ? ["Management accounts", "Competitor price checks"] : a.def.visibility === "counterparty" ? ["Its own terms with the company", "Public announcements"] : ["Public store announcements", "Shelf prices", "Press coverage"],
        source: "mock" as const,
      })),
  }));
  const reactionTree: ReactionTree = {
    id: `rt-${node.id}-${move.id}`,
    nodeId: node.id,
    moveId: move.id,
    seed: state.meta.seed,
    waves: waves.filter((w) => w.entries.length > 0),
    surprises: plan.surprises,
    macroDrift: [],
    createdAt: `round-${round}`,
  };

  const n = 300;
  const kept = 22 + (h32(node.id, move.id, resample) % 14);
  const clusters = 4 + (h32(node.id, move.id, "c") % 3);
  const all = first;
  const values = (key: KpiKey) => all.map((w) => w.kpiPreview[key] ?? 0);
  const stat = (key: KpiKey) => {
    const v = values(key);
    const min = Math.min(...v);
    const max = Math.max(...v);
    const mid = all[0].kpiPreview[key] ?? 0;
    const span = Math.max(Math.abs(max - min), Math.abs(mid) * 0.08, 1);
    return { kpi: key, mean: mid - span * 0.05, p5: min - span * 0.2, p50: mid, p95: max + span * 0.15, min: min - span * 0.45, max: max + span * 0.4 };
  };
  const cur = ctx.industry.currency;
  const useRevenue = (all[0].kpiPreview.revenueQ ?? 0) > 0;
  const distKey: KpiKey = useRevenue ? "revenueQ" : "cash";
  const lo = ((all[1].kpiPreview[distKey] ?? 0) + (all[0].kpiPreview[distKey] ?? 0)) / 2;
  const hi = ((all[2].kpiPreview[distKey] ?? 0) + (all[0].kpiPreview[distKey] ?? 0)) / 2;
  const [bandLo, bandHi] = lo <= hi ? [lo, hi] : [hi, lo];
  const rest = Math.max(0, 1 - all.reduce((s, w) => s + w.simShare, 0));
  const below = round2(all[1].simShare + rest * 0.45);
  const middle = round2(all[0].simShare + rest * 0.25);
  const trajectoryStats: TrajectoryStats = {
    n,
    kept,
    beamWidth: 5,
    depth: Math.max(1, waves.filter((w) => w.entries.length > 0).length + 1),
    seed: `${state.meta.seed}${resample ? `:${resample}` : ""}`,
    clusters,
    kpis: [stat("revenueQ"), stat("cash"), stat("ebitQ")],
    distribution: [
      {
        kpi: distKey,
        bands: [
          { label: `below ${money(bandLo, cur)}`, share: below, max: bandLo },
          { label: `${money(bandLo, cur)} to ${money(bandHi, cur)}`, share: middle, min: bandLo, max: bandHi },
          { label: `above ${money(bandHi, cur)}`, share: round2(Math.max(0, 1 - below - middle)), min: bandHi },
        ],
      },
    ],
    optionFrequencies: plan.actors.flatMap((a) => a.options.map((o) => ({ actorId: a.def.id, optionId: o.id, share: o.likelihood }))),
    surpriseFrequencies: plan.surprises.map((s) => ({ surpriseId: s.surpriseId ?? s.id, share: s.likelihood })),
  };

  let i = 0;
  let clock = 0;
  const step = (agentId: string, role: string, group: AgentTraceStep["group"], wave: number, phase: AgentTraceStep["phase"], summary: string, extra: Partial<AgentTraceStep> = {}): AgentTraceStep => {
    const durationMs = 300 + (h32(node.id, move.id, i) % 180);
    const s: AgentTraceStep = { id: `tr-${round}-${i}`, agentId, role, group, wave, phase, startedAt: clock, durationMs, summary, effectsCount: 0, mode: "mock", ...extra };
    i += 1;
    clock += durationMs;
    return s;
  };
  const agentTrace: AgentTraceStep[] = [];
  for (const wave of [1, 2, 3]) {
    const inWave = plan.actors.filter((a) => a.wave === wave);
    if (inWave.length === 0) continue;
    agentTrace.push(
      step("director", "Director", "white", wave, "ACTORS_REACT", `Wave ${wave}: activated ${inWave.map((a) => a.def.name).join(", ")}.`, { actorIds: inWave.map((a) => a.def.id), reactsTo: wave === 1 ? ["player"] : [] }),
    );
    for (const a of inWave) {
      agentTrace.push(
        step(a.agentId, a.role, a.def.group, wave, "ACTORS_REACT", `${a.def.name}: ${a.options.length} reaction options, most likely "${lower(a.options.reduce((b, o) => (o.likelihood > b.likelihood ? o : b)).description)}".`, {
          actorIds: [a.def.id],
          reactsTo: a.reactsTo,
          effectsCount: a.options.reduce((s, o) => s + o.effects.length, 0),
        }),
      );
    }
  }
  agentTrace.push(
    step("environment", "Environment agent", "white", 3, "ACTORS_REACT", plan.surprise ? `Surprise candidate this quarter: ${lower(plan.surprise.title)}.` : "No surprise candidate this quarter.", { effectsCount: plan.surprise?.effects.length ?? 0 }),
    step("sampler", "Trajectory sampler", "system", 3, "UPDATE_WORLD", `Sampled ${n} trajectories through the reaction options; kept ${kept} after beam pruning.`),
    step("pattern_discovery", "Pattern discovery", "white", 3, "UPDATE_WORLD", `Found ${mechanisms.length} recurring mechanisms across the trajectories.`),
    step("red_team", "Red team", "white", 3, "UPDATE_WORLD", "Checked the selection for optimism; confirmed the critical-risk world."),
    step("scenario_selection", "Scenario selection", "white", 3, "UPDATE_WORLD", `Selected ${worlds.length} future worlds from ${clusters} clusters.`),
  );

  return { worlds, mechanisms, trajectoryStats, reactionTree, agentTrace, warnings: [] };
}

// ---------------------------------------------------------------------------
// Choosing a world: a new immutable tree node
// ---------------------------------------------------------------------------

const SOURCE_BY_TYPE: Record<ActorDef["type"], string> = {
  competitor: "Monthly store price checks and announcements",
  customer: "Sales data and customer survey",
  partner: "Lease and supply offers received",
  regulator: "Authority announcements",
  public: "Trade and national press",
  internal: "Management accounts and board minutes",
  environment: "Statistics office releases",
};

function updateTripwires(state: WorldState, world: FutureWorld, ctx: GameContext, defs: Map<string, ActorDef>): Tripwire[] {
  const budget = ctx.company.entryDefaults.entryBudget.value;
  const envelope = state.company.strategy.activeMoves.flatMap((m) => m.actions).find((a) => a.lever === "finance" && a.action === "set_budget")?.params.capexEnvelope;
  const cashBase = typeof envelope === "number" ? envelope : budget;
  const out: Tripwire[] = state.tripwires.map((t) => {
    if (t.id === "tw-cash") {
      const ratio = state.company.kpis.cash / cashBase;
      return { ...t, status: ratio < 0.25 ? "tripped" : ratio < 0.45 ? "warning" : "ok" };
    }
    const c = t.condition;
    if (c && "path" in c && "op" in c && typeof c.value === "number" && (c.op === "<" || c.op === "<=" || c.op === ">" || c.op === ">=")) {
      let v: unknown = state;
      for (const key of c.path.split(".")) v = typeof v === "object" && v !== null && Object.hasOwn(v, key) ? (v as Record<string, unknown>)[key] : undefined;
      if (typeof v === "number") {
        const below = c.op === "<" || c.op === "<=";
        const hit = below ? v < c.value : v > c.value;
        const near = below ? v < c.value * 1.035 : v > c.value * 0.965;
        return { ...t, status: hit ? "tripped" : near ? "warning" : "ok" };
      }
    }
    return t;
  });
  // A watched reaction that happens again trips its signal.
  for (const r of world.reactions) {
    const i = out.findIndex((t) => t.id === `tw-${r.reactionType}`);
    if (i >= 0) out[i] = { ...out[i], status: out[i].status === "ok" ? "warning" : "tripped" };
  }
  // The Scribe adds one signal per round from the reaction that hurt most.
  const worst = world.reactions.find((r) => toneOf(r.reactionType, defs.get(r.actorId)?.type ?? "public") < 0 && !out.some((t) => t.id === `tw-${r.reactionType}`));
  if (worst && out.length < 5) {
    const def = defs.get(worst.actorId);
    out.push({
      id: `tw-${worst.reactionType}`,
      signal: `${worst.actorName}: ${lower(worst.description)}`,
      source: SOURCE_BY_TYPE[def?.type ?? "public"],
      threshold: "seen again within two quarters",
      frequency: def?.type === "internal" ? "monthly" : "quarterly",
      revisitDecision: impactOf(worst.reactionType).opportunity?.moveTitle ?? "The current move",
      status: "ok",
    });
  }
  return out;
}

function opportunitiesFrom(prev: WorldState, world: FutureWorld, round: number): Opportunity[] {
  const fresh: Opportunity[] = [];
  for (const r of world.reactions) {
    const o = impactOf(r.reactionType).opportunity;
    if (!o || fresh.some((x) => x.title === o.title)) continue;
    const id = `op-${round}-${r.reactionType}`;
    fresh.push({
      id,
      kind: o.kind,
      title: o.title,
      description: o.description,
      triggeredBy: [`ev-${round}-${r.actorId}`],
      suggestedLevers: o.levers,
      expiresRound: round + (o.urgency === 3 ? 1 : 2),
      urgency: o.urgency,
      createdRound: round,
      source: "rule",
      ruleId: `rule-${r.reactionType}`,
      justification: `${r.actorName}: ${lower(r.description)}.`,
      ...(o.forces ? { forcesDecision: true } : {}),
      prefillMove: { id: `move-r${round}-op-${r.reactionType}`, title: o.moveTitle, posture: o.posture, actions: [o.action], rationale: o.description, source: "opportunity", opportunityId: id },
    });
  }
  const carried = prev.opportunities.filter((o) => (o.expiresRound ?? round) >= round && !fresh.some((f) => f.title === o.title));
  return [...fresh, ...carried].sort((a, b) => b.urgency - a.urgency).slice(0, 5);
}

function allActorDefs(ctx: GameContext): Map<string, ActorDef> {
  const { industry, country, company } = ctx;
  const map = new Map<string, ActorDef>();
  for (const d of [...industry.competitors, ...industry.customerSegments, ...industry.partnerTypes, ...industry.otherActors, ...country.stakeholders, ...company.stakeholders]) map.set(d.id, d);
  return map;
}

export function fakeChooseWorld(tree: GameTree, nodeId: string, move: Move, worlds: FutureWorld[], worldId: string, ctx: GameContext): ChooseWorldResult {
  const parent = tree.nodes[nodeId];
  if (!parent) throw new Error(`Unknown node ${nodeId}`);
  const world = worldId === "worst" ? worlds.find((w) => w.isCriticalRisk) ?? worlds[worlds.length - 1] : worlds.find((w) => w.id === worldId);
  if (!world) throw new Error(`Unknown world ${worldId}`);
  const round = parent.state.meta.round + 1;
  const id = `n-${round}-${hash(`${nodeId}|${move.id}|${world.id}`)}`;
  const existing = tree.nodes[id];
  if (existing) {
    // The same decision and the same world were already explored from here: go there, do not duplicate.
    return { tree: { ...tree, currentId: id }, childNode: existing, opportunities: existing.state.opportunities, suggestedMoves: fakeSuggestMoves(existing.state, ctx).moves };
  }

  const defs = allActorDefs(ctx);
  const mods = modsFrom(world.reactions.map((r) => r.reactionType), world.effects);
  const { state, notes } = advance(parent.state, move, ctx, mods, world.effects);
  state.meta.phase = "COMPANY_RESPONDS";
  state.meta.originMoveId = move.id;
  state.meta.horizonRounds = 1;
  const cur = ctx.industry.currency;
  const before = parent.state.company.kpis;
  const k = state.company.kpis;

  const stamp = (wave: number) => `r${round}.w${wave}`;
  const events: WorldEvent[] = [
    { id: `ev-${round}-move`, round, wave: 0, source: "player", type: "move", title: move.title, description: move.rationale, effects: [], evidence: [], timestamp: stamp(0), moveId: move.id, visibility: "public" },
    ...world.reactions.map((r): WorldEvent => ({ id: `ev-${round}-${r.actorId}`, round, wave: r.wave, source: AGENT_BY_TYPE[defs.get(r.actorId)?.type ?? "public"].agentId, type: "reaction", title: r.title, description: r.description, effects: r.effects, evidence: r.evidence, timestamp: stamp(r.wave), actorId: r.actorId, visibility: r.visibility })),
    ...(world.surpriseIds ?? []).flatMap((sid): WorldEvent[] => {
      const s = ctx.industry.surprises.find((x) => `s-${x.id}` === sid || x.id === sid);
      return s ? [{ id: `ev-${round}-surprise`, round, wave: 3, source: "surprise", type: "surprise", title: s.title, description: s.description, effects: s.effects, evidence: [], timestamp: stamp(3), visibility: "public" }] : [];
    }),
    ...notes.map((note, i): WorldEvent => ({ id: `ev-${round}-model-${i}`, round, wave: 4, source: "model", type: "derived", title: note, description: note, effects: [], evidence: [], timestamp: stamp(4), visibility: "private" })),
    { id: `ev-${round}-close`, round, wave: 4, source: "model", type: "derived", title: `Quarter closed: revenue ${money(k.revenueQ, cur)}, cash ${money(k.cash, cur)}`, description: "State model recomputed the derived figures.", effects: [], evidence: [], timestamp: stamp(4), visibility: "private" },
  ];
  state.eventLog = [...state.eventLog, ...events];
  state.causalTimeline = [...state.causalTimeline, ...world.causalTimeline];

  for (const r of world.reactions) {
    const actor = state.actors[r.actorId];
    if (!actor) continue;
    const tone = toneOf(r.reactionType, actor.type);
    actor.lastActions = [...actor.lastActions.slice(-2), { id: `aa-${round}-${r.actorId}`, actorId: r.actorId, round, wave: r.wave, action: r.action, title: r.title, description: r.description, effects: r.effects, rationale: r.rationale, evidence: r.evidence, confidence: "assumption", visibility: r.visibility }];
    actor.memo = `Round ${round}: ${lower(r.description)}.`;
    if (actor.type === "competitor") actor.posture = tone < 0 ? "aggressive" : "watchful";
    if (actor.relationship !== undefined) actor.relationship = clamp(actor.relationship + tone * 0.1, -1, 1);
  }

  const { mechanisms } = distinctWorlds(parent, move, ctx, buildPlan(parent, move, ctx), 0);
  state.mechanisms = mechanisms.filter((m) => world.mechanismIds.includes(m.id));
  state.opportunities = opportunitiesFrom(parent.state, world, round);
  state.tripwires = updateTripwires(state, world, ctx, defs);
  state.memory = {
    summary: `${state.meta.quarterLabel}: ${world.title}.`,
    lastRounds: [...state.memory.lastRounds, { round, quarterLabel: state.meta.quarterLabel, moveTitle: move.title, worldTitle: world.title, summary: world.narrative, keyEvents: world.reactions.map((r) => r.title), kpis: world.kpiPreview }].slice(-6),
  };
  const suggested = fakeSuggestMoves(state, ctx).moves;
  state.nextActions = suggested;

  const kpiKeys = Object.keys(k) as KpiKey[];
  const child: TreeNode = {
    id,
    parentId: parent.id,
    round,
    kind: "outcome",
    state,
    moveTaken: move,
    worlds,
    mechanisms,
    chosenWorldId: world.id,
    pathPlausibility: parent.pathPlausibility * world.simShare,
    pathEstimatedLikelihood: (parent.pathEstimatedLikelihood ?? 1) * world.estimatedLikelihood,
    diffFromParent: {
      kpis: kpiKeys.filter((key) => k[key] !== before[key]).map((key) => ({ key, from: before[key], to: k[key], delta: k[key] - before[key], ...(before[key] !== 0 ? { deltaPct: round2(((k[key] - before[key]) / Math.abs(before[key])) * 100) } : {}) })),
      changes: [],
      summary: world.causalTimeline.flatMap((s) => (s.actorId === "player" ? [] : s.changed)).slice(0, 8),
    },
    createdAt: `round-${round}`,
    childIds: [],
    label: world.title,
  };
  const nextTree: GameTree = {
    ...tree,
    nodes: { ...tree.nodes, [parent.id]: { ...parent, childIds: [...parent.childIds, id] }, [id]: child },
    currentId: id,
  };
  return { tree: nextTree, childNode: child, opportunities: state.opportunities, suggestedMoves: suggested };
}

export function fakeReport(tree: GameTree, leafIds: string[]): Report {
  const pathTo = (leafId: string): TreeNode[] => {
    const out: TreeNode[] = [];
    let cur: TreeNode | undefined = tree.nodes[leafId];
    while (cur) {
      out.unshift(cur);
      cur = cur.parentId ? tree.nodes[cur.parentId] : undefined;
    }
    return out;
  };
  const paths = leafIds.map((leafId, i) => {
    const nodes = pathTo(leafId);
    const leaf = nodes[nodes.length - 1];
    return {
      leafId,
      label: `Path ${String.fromCharCode(65 + i)}`,
      pathPlausibility: leaf?.pathPlausibility ?? 1,
      series: nodes.map((n) => ({ round: n.round, quarterLabel: n.state.meta.quarterLabel, kpis: { revenueQ: n.state.company.kpis.revenueQ, cash: n.state.company.kpis.cash, marketSharePct: n.state.company.kpis.marketSharePct } })),
      strengthen: ["Agree tranche conditions with finance before launch", "Secure rent caps before the first stores trade"],
      robustness: 0.5,
    };
  });
  const root = tree.nodes[tree.rootId];
  return {
    compare: { paths, ranking: [...leafIds], whatChanged: [] },
    memo: {
      plans: paths.map((p) => ({ leafId: p.leafId, title: p.label, summary: "Fake report: the real memo is built by the engine.", actions: pathTo(p.leafId).flatMap((n) => (n.moveTaken ? [n.moveTaken.title] : [])) })),
      contingencies: [],
      decisionPoints: [],
      risks: [],
      signalsToWatch: root?.state.tripwires ?? [],
      assumptionRegister: root?.state.company.assumptions ?? [],
      conditionalStrategy: "Proceed with the committed entry. If the leader's price index falls below 0.94, switch to the service-led plan. If entry cash falls below 25% of the envelope, suspend further openings.",
    },
    markdown: "# Decision memo (fake)\n",
  };
}
