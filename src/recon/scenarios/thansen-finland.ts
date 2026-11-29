// Scenario: Thansen (Danish auto-parts retailer, 172 stores in DK/NO/SE) considers entering Finland.
// The entry is hypothetical. Public facts carry their source; internal leadership records are SYNTHETIC.
import type { ActorDef, DecisionDef, EventDef, Scenario, VarDef, WorldState } from "../engine/types";

const cap = (id: string, label: string, hint: string): VarDef => ({ id, label, group: "capabilities", scale: 10, min: 0, max: 100, digits: 0, goodUp: true, hint });
const org = (id: string, label: string, hint: string, goodUp?: boolean): VarDef => ({ id, label, group: "organisation", scale: 10, min: 0, max: 100, digits: 0, goodUp, hint });
const hidden = (id: string, scale = 1, min?: number, max?: number): VarDef => ({ id, label: id, group: "hidden", scale, min, max, show: false });

const vars: VarDef[] = [
  { id: "stores", label: "Stores open", group: "numbers", scale: 2, min: 0, digits: 0, goodUp: true },
  { id: "revenueQ", label: "Revenue / quarter", group: "numbers", scale: 1, unit: "M€", digits: 2, goodUp: true },
  { id: "grossMarginPct", label: "Gross margin", group: "numbers", scale: 3, unit: "%", digits: 1, goodUp: true },
  { id: "ebitQ", label: "EBIT / quarter", group: "numbers", scale: 0.5, unit: "M€", digits: 2, goodUp: true },
  { id: "cumCash", label: "Cumulative cash", group: "numbers", scale: 3, unit: "M€", digits: 1, goodUp: true },
  { id: "capitalCommitted", label: "Capital committed", group: "numbers", scale: 3, unit: "M€", digits: 1, goodUp: false },
  { id: "headcount", label: "Staff in Finland", group: "numbers", scale: 10, min: 0, digits: 0 },
  cap("marketInsight", "Local market insight", "How well the company understands Finnish customers, competitors and suppliers"),
  cap("decisionSpeed", "Decision speed", "How fast Finnish decisions get made"),
  cap("customerTrust", "Customer trust", "Finnish customers' trust in the brand"),
  cap("customerExperience", "Customer experience", "Service, availability and language in stores and online"),
  cap("talentAccess", "Access to talent", "Ability to recruit Finnish-speaking staff and managers"),
  cap("executionCapacity", "Execution capacity", "People and management time available for Finland"),
  cap("legalReadiness", "Legal readiness", "Entity, registrations, employment and compliance in place"),
  cap("alignment", "Internal alignment", "Clarity of roles and agreement inside the company"),
  cap("boardConfidence", "Board confidence", "The board's confidence in the Finnish plan"),
  org("nordicControl", "Decisions taken at Nordic HQ", "Share of Finnish decisions made by the Nordic management"),
  org("fiAutonomy", "Finnish decision rights", "Decision rights of the Finnish team", true),
  org("swedenProgress", "Swedish rollout on plan", "Progress of the Swedish rollout (public target 40 stores)", true),
  org("volumeBonus", "Sales bonus tied to volume", "Share of the sales bonus paid on volume"),
  { id: "dcLoad", label: "Swedish DC load", group: "organisation", scale: 10, min: 0, max: 130, digits: 0, goodUp: false, hint: "Load on the shared distribution centre (over 85 = strained)" },
  { id: "awareness", label: "Brand awareness", group: "market", scale: 10, min: 0, max: 100, digits: 0, goodUp: true },
  { id: "priceIndex", label: "Price vs Motonet", group: "market", scale: 3, min: 80, max: 120, digits: 0, hint: "100 = same price level on overlapping lines" },
  { id: "competitivePressure", label: "Competitive pressure", group: "market", scale: 10, min: 0, max: 100, digits: 0, goodUp: false },
  { id: "thansenShare", label: "Share of target market", group: "market", scale: 1, unit: "%", digits: 1, goodUp: true },
  { id: "b2bAccounts", label: "Workshop accounts", group: "market", scale: 40, min: 0, digits: 0, goodUp: true },
  { id: "motonetShare", label: "Motonet share", group: "hidden", scale: 0.5, show: false },
  { id: "biltemaShare", label: "Biltema share", group: "hidden", scale: 0.5, show: false },
  { id: "salesAttainment", label: "Sales target attainment", group: "hidden", scale: 5, show: false },
  { id: "homeService", label: "Home-market service level", group: "hidden", scale: 10, show: false },
  { id: "termsAssurance", label: "Assurance over working conditions", group: "hidden", scale: 10, show: false },
  { id: "rentLevel", label: "Rent level", group: "hidden", scale: 5, min: 80, max: 140, show: false },
  { id: "cashFlowQ", label: "Cash flow / quarter", group: "hidden", scale: 0.5, show: false },
  hidden("opexQ"), hidden("capexQ"), hidden("oneOffQ"), hidden("fixedCostQ", 1, 0), hidden("wageMult", 0.05), hidden("privateLabel", 3, 0, 40),
  hidden("eventDemand", 0.1), hidden("discountDrag", 1, 0), hidden("serviceRevQ", 0.2, 0), hidden("motonetDefense", 0.5), hidden("biltemaDefense", 0.5),
  hidden("motonetStaffLoss", 1, 0), hidden("homeServiceBoost", 5, 0), hidden("workshopValue"), hidden("pamLeverage"), hidden("unionRelations", 10, 0, 100), hidden("winterQuarter"),
];

const ENTITY = { evidenceId: "syn-entry-policy", anyFlag: ["entity_branch", "entity_subsidiary"], why: "The synthetic board policy requires a registered branch or subsidiary for this commitment", topic: "legal_entity" };
const NO_GATE = { lacks: "stage_gate", why: "The board's stage gate is on: no new store capital before a payback case", topic: "cash_budget" };

const decisions: DecisionDef[] = [
  // ---- physical
  {
    id: "pilot_stores", title: "Open 2 pilot stores in the capital area", category: "physical", topics: ["footprint"],
    summary: "Lease, fit out and staff two stores; they open next quarter.",
    requires: [ENTITY, NO_GATE],
    effects: [
      { path: "capexQ", value: [1.8, 2.3], note: "Fit-out and inventory" },
      { path: "stores", value: 2, delay: 1, note: "Two pilot stores open" },
      { path: "headcount", value: 16, delay: 1 },
      { path: "awareness", value: 3, delay: 1 },
      { path: "executionCapacity", value: [-10, -6] },
      { path: "swedenProgress", value: -3 },
    ],
    consequences: ["Stores open next quarter (lease, fit-out, hiring)", "Shares the Swedish distribution centre and the Nordic management's time"],
    assumptions: [{ text: "About 1 M€ per store for fit-out and inventory (Puuilo reports 0.3 M€ capex + 1.5 M€ inventory for its larger stores)", basis: "assumption" }],
  },
  {
    id: "cluster_stores", title: "Open a 6-store cluster (capital area + Tampere)", category: "physical", topics: ["footprint", "resource_strain"],
    summary: "Six stores at once for faster awareness and scale; they open in two quarters.",
    requires: [ENTITY, NO_GATE, { path: "executionCapacity", gte: 50, why: "Execution capacity is too low for six openings at once (needs 50)" }],
    effects: [
      { path: "capexQ", value: [5.5, 7.0], note: "Fit-out and inventory for six stores" },
      { path: "stores", value: 6, delay: 2, note: "Six cluster stores open" },
      { path: "headcount", value: 48, delay: 2 },
      { path: "awareness", value: 8, delay: 2 },
      { path: "executionCapacity", value: [-24, -16] },
      { path: "swedenProgress", value: -8 },
    ],
    consequences: ["Faster awareness and scale, but ties up the organisation for two quarters", "Puts the shared Swedish DC over its comfortable load"],
  },
  {
    id: "fi_3pl", title: "Contract a Finnish 3PL warehouse", category: "physical", topics: ["logistics"],
    summary: "Serve Finland from a local logistics partner instead of the Swedish DC.",
    effects: [
      { path: "capexQ", value: 0.3 },
      { path: "flag:fi_dc", value: true, delay: 1, note: "Finnish 3PL warehouse in use" },
      { path: "fixedCostQ", value: 0.08 },
      { path: "customerExperience", value: [4, 8], delay: 1 },
    ],
  },
  {
    id: "webshop", title: "Launch a Finnish webshop with pickup points", category: "physical", topics: ["online", "footprint"],
    summary: "Sell online nationwide before or alongside stores.",
    requires: [{ path: "legalReadiness", gte: 20, why: "The model requires a reviewed online launch plan (readiness score 20)" }],
    effects: [{ path: "capexQ", value: 0.4 }, { path: "flag:online", value: true }, { path: "fixedCostQ", value: 0.03 }, { path: "awareness", value: 3 }],
  },
  // ---- people
  {
    id: "hire_cm", title: "Hire a Finnish country manager and a local sales lead", category: "people", topics: ["local_org", "decision_rights", "talent"],
    summary: "A local leader with Finnish market knowledge and own decision rights.",
    requires: [ENTITY],
    effects: [
      { path: "actor:fi_cm.active", value: true, note: "Country manager starts" },
      { path: "flag:local_leader", value: true },
      { path: "flag:nordic_hub_model", value: false },
      { path: "marketInsight", value: [10, 18], delay: 1, note: "Local market knowledge reaches decisions" },
      { path: "decisionSpeed", value: [4, 10], delay: 1 },
      { path: "talentAccess", value: [8, 14], delay: 1 },
      { path: "fiAutonomy", value: 35 },
      { path: "nordicControl", value: -25 },
      { path: "fixedCostQ", value: 0.08 },
      { path: "headcount", value: 2 },
    ],
    consequences: [
      "Local market knowledge and faster local decisions (from next quarter)",
      "Moves decision rights from the Nordic HQ to Finland: Nordic management loses control",
      "The new country manager is rewarded on Finnish revenue and on own decision rights",
    ],
  },
  {
    id: "nordic_hub", title: "Run Finland from the Nordic HQ (distributed model)", category: "people", topics: ["local_org", "resource_strain"],
    summary: "No local leadership; existing Nordic managers take Finland on top of Sweden.",
    excludes: ["local_leader"],
    effects: [{ path: "flag:nordic_hub_model", value: true }, { path: "nordicControl", value: 5 }, { path: "executionCapacity", value: [-6, -3] }, { path: "marketInsight", value: 2 }, { path: "swedenProgress", value: -2 }, { path: "fixedCostQ", value: 0.02 }],
  },
  {
    id: "poach_managers", title: "Recruit experienced store managers from Motonet and Biltema", category: "people", topics: ["talent", "labour_law"],
    summary: "Buy local retail know-how quickly with a wage premium.",
    requires: [ENTITY],
    effects: [
      { path: "talentAccess", value: [10, 16] },
      { path: "executionCapacity", value: [6, 10], delay: 1 },
      { path: "marketInsight", value: 4, delay: 1 },
      { path: "motonetStaffLoss", value: 4 },
      { path: "flag:poached", value: true },
      { path: "fixedCostQ", value: 0.04 },
      { path: "wageMult", value: 0.02 },
    ],
    consequences: ["Competitors see who left: non-compete and counter-offer reactions become possible"],
  },
  {
    id: "agency_staff", title: "Staff stores through a staffing agency", category: "people", topics: ["talent", "labour_law"],
    summary: "Fast and flexible staffing without own employment contracts.",
    effects: [{ path: "flag:agency_staff", value: true }, { path: "talentAccess", value: 8 }, { path: "customerExperience", value: [-7, -4], delay: 1 }, { path: "fixedCostQ", value: -0.02 }],
    consequences: ["Lower service quality from temporary staff", "Retail agency work is a known issue for the service union"],
  },
  {
    id: "margin_bonus", title: "Tie the sales bonus to gross margin instead of volume", category: "people", topics: ["incentives"],
    summary: "Change what sellers are rewarded on.",
    effects: [
      { path: "actor:sales.w.salesAttainment", op: "set", value: 0.3 },
      { path: "actor:sales.w.grossMarginPct", op: "set", value: 1.5 },
      { path: "volumeBonus", op: "set", value: 25 },
      { path: "alignment", value: -3 },
    ],
    consequences: ["Changes the sales team's incentives, so its behaviour changes (discounting vs. upselling)"],
  },
  // ---- language & culture
  {
    id: "finnish_cx", title: "Build Finnish-language customer service and webshop", category: "language", topics: ["language", "regulatory_product", "b2b"],
    summary: "Staff the customer support desk and localise the webshop and trade-account materials.",
    requires: [{ path: "talentAccess", gte: 30, why: "Needs Finnish-speaking staff first (access to talent 30)", topic: "talent" }],
    effects: [
      { path: "flag:localising_cx", value: true },
      { path: "flag:finnish_cx", value: true, delay: 1, note: "Finnish customer support and webshop live" },
      { path: "flag:lang_nordic", value: false },
      { path: "customerTrust", value: [8, 14], delay: 1 },
      { path: "customerExperience", value: [6, 10], delay: 1 },
      { path: "oneOffQ", value: 0.25 },
      { path: "fixedCostQ", value: 0.05 },
      { path: "headcount", value: 4 },
    ],
    consequences: ["Raises trust and service, opens the trade (workshop) segment", "Product instructions are reviewed separately for the assortment"],
  },
  {
    id: "nordic_language", title: "Serve customers in English and Swedish from the Nordic hub", category: "language", topics: ["language", "regulatory_product"],
    summary: "Use the existing Nordic customer support desk. Product instructions have a separate approval process.",
    excludes: ["finnish_cx"],
    requires: [{ lacks: "localising_cx", why: "The board has committed to the Finnish support rollout" }],
    effects: [{ path: "flag:lang_nordic", value: true }, { path: "customerTrust", value: [-6, -3] }, { path: "fixedCostQ", value: -0.01 }],
    consequences: ["Cheaper now; lowers trust and keeps workshops away", "Product safety information may have to be in Finnish and Swedish"],

  },
  {
    id: "product_guides", title: "Verify Finnish and Swedish instructions for the retail assortment", category: "legal", topics: ["regulatory_product"],
    summary: "Have a specialist check the required Finnish and Swedish operating and safety instructions before listing the new equipment range.",
    effects: [{ path: "flag:product_guides", value: true, note: "Required instructions verified for the retail assortment" }, { path: "oneOffQ", value: 0.04 }],
  },
  {
    id: "equipment_range", title: "List the new workshop equipment for consumers", category: "commercial", topics: ["regulatory_product", "demand"],
    summary: "Extend the webshop assortment with equipment that requires written operating and safety instructions.",
    requires: [
      { has: "online", why: "This assortment is sold through the Finnish webshop", topic: "online" },
      { has: "product_guides", why: "KKV requires Finnish and Swedish user instructions for these consumer products", topic: "regulatory_product", evidenceId: "fi-instructions" },
    ],
    effects: [{ path: "flag:equipment_range", value: true }, { path: "oneOffQ", value: 0.09 }],
  },
  // ---- legal & admin
  {
    id: "fi_branch", title: "Register a Finnish branch (sivuliike)", category: "legal", topics: ["legal_entity"],
    summary: "The branch operates on behalf of the Danish parent. The demo assumes registration is completed this quarter.",
    excludes: ["entity_subsidiary"],
    effects: [{ path: "flag:entity_branch", value: true, note: "Branch registered" }, { path: "legalReadiness", value: 25 }, { path: "oneOffQ", value: 0.02 }],
  },
  {
    id: "fi_subsidiary", title: "Found a Finnish subsidiary (Oy) with a local board", category: "legal", topics: ["legal_entity", "decision_rights"],
    summary: "Separate liability and local governance; takes a quarter.",
    effects: [
      { path: "flag:entity_subsidiary", value: true, delay: 1, note: "Subsidiary registered" },
      { path: "legalReadiness", value: 35, delay: 1 },
      { path: "oneOffQ", value: 0.08 },
      { path: "fiAutonomy", value: 10 },
      { path: "boardConfidence", value: 4 },
    ],
    consequences: ["Store openings and hiring wait one more quarter for the registration", "A local board gives the Finnish team formal decision rights"],
  },
  {
    id: "join_tes", title: "Join the commerce employers' association (commerce TES)", category: "legal", topics: ["labour_law", "talent"],
    summary: "Join the employer association for support with implementing the commerce agreement.",
    requires: [ENTITY],
    effects: [{ path: "flag:tes", value: true }, { path: "legalReadiness", value: 10 }, { path: "talentAccess", value: 6 }, { path: "unionRelations", value: 20 }, { path: "wageMult", value: 0.01 }],
    assumptions: [{ text: "PAM identifies the commerce agreement as generally binding. Its minimum terms apply to covered employment regardless of association membership.", basis: "empirical" }],
  },
  {
    id: "exclusive_tyre", title: "Sign a 3-year exclusive tyre-hotel partnership", category: "legal", topics: ["partner_contracts"],
    summary: "Tyre fitting and storage through one partner; binding for three years.",
    excludes: ["own_tyre_service"],
    effects: [{ path: "flag:exclusive_tyre", value: true }, { path: "serviceRevQ", value: 0.25 }, { path: "serviceRevQ", value: -0.25, delay: 12 }, { path: "flag:exclusive_tyre", value: false, delay: 12, note: "Tyre partnership exclusivity expired" }, { path: "customerExperience", value: 4, delay: 1 }, { path: "oneOffQ", value: 0.05 }],
    consequences: ["Binding: rules out an own tyre-fitting service for three years"],
  },
  // ---- commercial
  {
    id: "own_tyre_service", title: "Build an own tyre-fitting and storage service", category: "commercial", topics: ["partner_contracts", "footprint"],
    summary: "Own service bays at the stores.",
    requires: [{ path: "stores", gte: 2, why: "Needs at least 2 open stores" }],
    excludes: ["exclusive_tyre"],
    effects: [{ path: "capexQ", value: 0.8 }, { path: "serviceRevQ", value: 0.35, delay: 1 }, { path: "flag:own_tyre_service", value: true }, { path: "headcount", value: 6 }, { path: "customerExperience", value: 3, delay: 1 }],
  },
  {
    id: "price_below", title: "Price 5 % below Motonet on overlapping lines", category: "commercial", topics: ["competitive_price"],
    summary: "Win price-sensitive customers at the cost of margin.",
    effects: [{ path: "priceIndex", value: -5 }],
  },
  {
    id: "b2b_programme", title: "Launch a trade programme for independent workshops", category: "commercial", topics: ["b2b"],
    summary: "Trade accounts, delivery and credit for local garages.",
    requires: [{ active: "fi_cm", why: "Needs a local sales lead (hire a country manager first)", topic: "local_org" }, { has: "finnish_cx", why: "Workshops expect Finnish service and documentation", topic: "language" }],
    effects: [{ path: "flag:b2b", value: true }, { path: "fixedCostQ", value: 0.04 }, { path: "headcount", value: 3 }],
  },
  {
    id: "brand_campaign", title: "Run a Finnish brand campaign", category: "commercial", topics: ["customer_awareness"],
    summary: "Buy awareness instead of waiting for it.",
    effects: [{ path: "oneOffQ", value: 0.3 }, { path: "awareness", value: [8, 14] }],
  },
  // ---- governance
  {
    id: "decision_rights", title: "Agree decision rights between the Nordic HQ and Finland", category: "governance", topics: ["decision_rights", "local_org"],
    summary: "Write down who decides what (assortment, prices, hiring, capex).",
    requires: [{ active: "fi_cm", why: "There is no Finnish leader to share decision rights with yet", topic: "decision_rights" }],
    effects: [{ path: "flag:decision_rights", value: true }, { path: "nordicControl", op: "set", value: 55 }, { path: "fiAutonomy", op: "set", value: 55 }, { path: "alignment", value: [8, 14] }, { path: "decisionSpeed", value: 6 }],
  },
  {
    id: "shared_targets", title: "Add Finnish revenue to the Nordic management's targets", category: "governance", topics: ["incentives", "resource_strain"],
    summary: "Make the Nordic managers share in Finland's success.",
    effects: [
      { path: "actor:nordic_mgmt.w.revenueQ", op: "set", value: 1.5 },
      { path: "actor:nordic_mgmt.w.nordicControl", op: "mul", value: 0.5 },
      { path: "alignment", value: 4 },
    ],
    consequences: ["Changes the Nordic management's incentives: helping Finland starts to pay for them"],
  },
];

const actors: ActorDef[] = [
  {
    id: "board", name: "Board and owners", role: "Approves capital", group: "internal", influence: 0.9, threshold: 0.5,
    incentives: { ebitQ: 1, cumCash: 0.3 }, targets: { cumCash: { gte: -8 } }, topics: ["cash_budget"],
    incentiveNote: "Group profit and cash within the entry budget",
    reactions: [
      { id: "stage_gate", label: "Require a stage gate before more store capital", bias: 0.3, cooldown: 4, when: [{ lacks: "stage_gate" }, { path: "cumCash", lte: -6 }], effects: [{ path: "flag:stage_gate", value: true }, { path: "decisionSpeed", value: -6 }, { path: "boardConfidence", value: -6 }], topics: ["cash_budget", "governance"], signal: "Board asks for a payback case before approving the next stores" },
      { id: "lift_gate", label: "Lift the stage gate", bias: 0.8, when: [{ has: "stage_gate" }, { path: "ebitQ", gte: 0 }], effects: [{ path: "flag:stage_gate", value: false }, { path: "boardConfidence", value: 5 }], topics: ["cash_budget"] },
      { id: "back_growth", label: "Back a faster rollout", bias: 0.4, when: [{ path: "ebitQ", gte: 0.05 }, { path: "stores", gte: 2 }], effects: [{ path: "boardConfidence", value: 8 }, { path: "executionCapacity", value: 6 }], topics: ["footprint"] },
    ],
  },
  {
    id: "cfo", name: "CFO", role: "Group finance", group: "internal", influence: 0.7, threshold: 0.6,
    incentives: { ebitQ: 1, grossMarginPct: 0.6 }, targets: { ebitQ: { gte: -0.25 } }, topics: ["cash_budget"],
    incentiveNote: "Group EBIT and gross margin",
    reactions: [
      { id: "tighten", label: "Tighten spending approvals for Finland", cost: 0.1, effects: [{ path: "oneOffQ", value: -0.12 }, { path: "decisionSpeed", value: [-10, -6] }, { path: "executionCapacity", value: -4 }], topics: ["cash_budget", "decision_rights"], signal: "Approval lead times for Finnish purchases grow" },
      { id: "block_discounts", label: "Block discounting without finance sign-off", when: [{ path: "discountDrag", gte: 0.5 }], effects: [{ path: "discountDrag", op: "set", value: 0 }, { path: "priceIndex", value: 2 }, { path: "alignment", value: -3 }], topics: ["incentives"] },
    ],
  },
  {
    id: "nordic_mgmt", name: "Nordic management", role: "Runs the Swedish rollout; owns Finland today", group: "internal", influence: 0.8, threshold: 0.6,
    incentives: { nordicControl: 1, swedenProgress: 1.2 }, targets: { swedenProgress: { gte: 80 }, nordicControl: { gte: 50 } }, topics: ["resource_strain", "decision_rights"],
    incentiveNote: "The Swedish rollout target and control over Nordic decisions",
    reactions: [
      { id: "keep_control", label: "Route Finnish decisions back through the Nordic HQ", when: [{ path: "fiAutonomy", gte: 25 }, { lacks: "decision_rights" }], effects: [{ path: "nordicControl", value: 15 }, { path: "fiAutonomy", value: -12 }, { path: "decisionSpeed", value: [-9, -5] }, { path: "alignment", value: -4 }], topics: ["decision_rights", "local_org"], signal: "Finnish proposals start waiting for the Nordic weekly meeting" },
      { id: "prioritise_sweden", label: "Pull people and DC slots back to the Swedish rollout", effects: [{ path: "swedenProgress", value: 8 }, { path: "executionCapacity", value: [-12, -8] }, { path: "customerExperience", value: -3 }], topics: ["resource_strain", "logistics"], signal: "Swedish openings stay on plan while Finnish tasks slip" },
      { id: "lend_staff", label: "Lend experienced Nordic staff to Finland", effects: [{ path: "executionCapacity", value: 8 }, { path: "marketInsight", value: 2 }, { path: "customerExperience", value: 3 }, { path: "swedenProgress", value: -4 }], topics: ["resource_strain"] },
    ],
  },
  {
    id: "fi_cm", name: "Finnish country manager", role: "Leads Finland (once hired)", group: "internal", influence: 0.6, threshold: 0.5, active: false,
    incentives: { revenueQ: 1, fiAutonomy: 1 }, targets: { fiAutonomy: { gte: 45 } }, topics: ["local_org", "decision_rights"],
    incentiveNote: "Finnish revenue and own decision rights",
    reactions: [
      { id: "localise", label: "Localise assortment, prices and campaigns", when: [{ path: "fiAutonomy", gte: 35 }], effects: [{ path: "marketInsight", value: 5 }, { path: "customerTrust", value: [3, 6] }, { path: "awareness", value: 3 }, { path: "nordicControl", value: -5 }], topics: ["local_org"] },
      { id: "escalate", label: "Escalate decision rights to the CEO", cost: 0.2, when: [{ lacks: "decision_rights" }], effects: [{ path: "fiAutonomy", value: 8 }, { path: "alignment", value: -6 }, { path: "nordicControl", value: -4 }], topics: ["decision_rights"], signal: "Country manager raises decision rights in 1:1s with the CEO" },
      { id: "resign", label: "Country manager resigns", exit: true, bias: -1.2, when: [{ path: "fiAutonomy", lte: 30 }], effects: [{ path: "actor:fi_cm.active", value: false }, { path: "marketInsight", value: [-14, -8] }, { path: "decisionSpeed", value: -6 }, { path: "talentAccess", value: -6 }, { path: "fiAutonomy", op: "set", value: 10 }, { path: "flag:cm_left", value: true }], topics: ["local_org", "decision_rights", "talent"], signal: "Country manager stops proposing; headhunters call the Finnish team" },
    ],
  },
  {
    id: "sales", name: "Sales team", role: "Store and trade sellers", group: "internal", influence: 0.5, threshold: 0.3,
    incentives: { salesAttainment: 1, grossMarginPct: 0.2 }, targets: { salesAttainment: { gte: 95 } }, topics: ["incentives"],
    incentiveNote: "Bonus on sales volume vs. target",
    reactions: [
      { id: "discount", label: "Discount to hit volume targets", when: [{ path: "stores", gte: 1 }], effects: [{ path: "priceIndex", value: [-4, -2] }, { path: "discountDrag", value: 1 }, { path: "customerTrust", value: 1 }], topics: ["incentives"], signal: "Share of receipts with manual discounts rises" },
      { id: "upsell", label: "Push services and private label", cost: 0.1, when: [{ path: "stores", gte: 1 }], effects: [{ path: "privateLabel", value: 4 }, { path: "customerExperience", value: 2 }], topics: ["incentives"] },
    ],
  },
  {
    id: "logistics", name: "Nordic logistics", role: "Runs the shared Swedish DC", group: "internal", influence: 0.5, threshold: 0.4,
    incentives: { homeService: 1 }, targets: { homeService: { gte: 95 } }, topics: ["logistics"],
    incentiveNote: "Service level to the home-market stores",
    reactions: [
      { id: "deprioritise_fi", label: "Serve home-market stores first when the DC is full", when: [{ path: "dcLoad", gte: 85 }], effects: [{ path: "customerExperience", value: [-10, -6] }, { path: "homeServiceBoost", value: 8 }], topics: ["logistics", "resource_strain"], signal: "In-stock rate in Finnish stores falls below 95 %" },
    ],
  },
  {
    id: "motonet", name: "Motonet", role: "Finnish market leader", group: "external", influence: 0.9, threshold: 0.5,
    incentives: { motonetShare: 1, motonetStaffLoss: -0.3 }, topics: ["competitive_price"],
    incentiveNote: "Market share in its core regions",
    reactions: [
      { id: "member_prices", label: "Member-price campaign on overlapping lines", cost: 0.5, effects: [{ path: "competitivePressure", value: [12, 20] }, { path: "motonetDefense", value: 0.4 }, { path: "priceIndex", value: 2 }], topics: ["competitive_price"], signal: "Motonet member offers on oils, batteries and tyres in the capital area" },
      { id: "store_nearby", label: "Open or enlarge a store near Thansen", cost: 0.6, cooldown: 6, when: [{ path: "stores", gte: 3 }], effects: [{ path: "competitivePressure", value: 8, delay: 2 }, { path: "motonetDefense", value: 0.8, delay: 2 }], topics: ["competitive_price", "footprint"], signal: "Building permits and job ads for a Motonet store in the same retail park" },
      { id: "non_compete", label: "Counter-offers and non-compete letters to recruited managers", when: [{ has: "poached" }], effects: [{ path: "talentAccess", value: [-10, -6] }, { path: "executionCapacity", value: -4 }, { path: "motonetStaffLoss", value: -3 }], topics: ["talent", "labour_law"], signal: "Recruited managers receive non-compete letters" },
    ],
  },
  {
    id: "biltema", name: "Biltema", role: "Low-price competitor", group: "external", influence: 0.6, threshold: 0.6,
    incentives: { biltemaShare: 1 }, topics: ["competitive_price"], incentiveNote: "Market share as the price leader",
    reactions: [{ id: "match", label: "Match prices on comparable items", cost: 0.15, effects: [{ path: "competitivePressure", value: [5, 10] }, { path: "biltemaDefense", value: 0.3 }, { path: "priceIndex", value: 1 }], topics: ["competitive_price"], signal: "Biltema price tags on comparable items move to Thansen's level" }],
  },
  {
    id: "workshops", name: "Independent workshops", role: "Trade (B2B) customers, modelled as a group", group: "external", influence: 0.5, threshold: 0,
    incentives: {}, topics: ["b2b"], incentiveNote: "Parts availability, Finnish service and credit terms",
    reactions: [
      { id: "trial", label: "Trial Thansen as a parts supplier", gainFrom: "workshopValue", when: [{ has: "b2b" }], effects: [{ path: "b2bAccounts", value: [20, 40] }], topics: ["b2b", "language"], signal: "Trade accounts opened per month" },
    ],
  },
  {
    id: "pam", name: "Service union PAM", role: "Retail employees' union", group: "external", influence: 0.5, threshold: 0.5,
    incentives: { termsAssurance: 1 }, targets: { termsAssurance: { gte: 80 } }, topics: ["labour_law"], incentiveNote: "Evidence of compliant working conditions and secure jobs",
    reactions: [{ id: "campaign", label: "Public campaign about agency staff and terms of employment", gainFrom: "pamLeverage", cost: 0.3, cooldown: 3, when: [{ path: "headcount", gte: 10 }, { lacks: "tes" }], effects: [{ path: "customerTrust", value: [-10, -6] }, { path: "talentAccess", value: -6 }], topics: ["labour_law"], signal: "PAM newsletters and social posts mention Thansen" }],
  },
  {
    id: "landlords", name: "Retail-park landlords", role: "Lease new units (group)", group: "external", influence: 0.4, threshold: 0,
    incentives: { rentLevel: 1 }, topics: ["footprint"], incentiveNote: "Rent level of new leases",
    reactions: [{ id: "raise_rent", label: "Raise asking rents for new units", cost: 0.9, cooldown: 4, when: [{ path: "stores", gte: 4 }], effects: [{ path: "rentLevel", value: [5, 10] }], topics: ["footprint"], signal: "Asking rents in retail parks where Thansen looks for units" }],
  },
];

const events: EventDef[] = [
  { id: "hard_winter", title: "Early, hard winter lifts tyre and battery demand", rate: 0.35, basis: "assumption", when: [{ path: "winterQuarter", gte: 1 }], effects: [{ path: "eventDemand", value: [0.08, 0.15] }], topics: ["demand"], source: undefined, signal: "Traficom winter-tyre period (Nov–Mar) starts with snow" },
  { id: "tes_round", title: "Unexpected local payroll pressure", rate: 0.25, basis: "assumption", when: [{ path: "headcount", gte: 10 }], effects: [{ path: "wageMult", value: [0.02, 0.035] }], topics: ["labour_law"] },
  { id: "safety_notice", title: "A customer complaint triggers a review of product instructions", rate: 0.2, basis: "assumption", when: [{ lacks: "product_guides" }, { path: "stores", gte: 1 }], effects: [{ path: "oneOffQ", value: [0.15, 0.3] }, { path: "customerTrust", value: -4 }, { path: "decisionSpeed", value: -3 }], topics: ["language", "regulatory_product"], signal: "Customer complaints about missing instructions" },
  { id: "supplier_delay", title: "Supplier delays to the Nordic DC", rate: 0.1, basis: "assumption", effects: [{ path: "customerExperience", value: -5 }], topics: ["logistics"] },
  { id: "slowdown", title: "Consumer spending slows", rate: 0.08, basis: "assumption", effects: [{ path: "eventDemand", value: -0.06 }], topics: ["demand"] },
];

function model(s: WorldState) {
  const v = s.v;
  const f = (x: string) => s.flags.includes(x);
  const qi = (s.quarter + 0) % 4; // start = Q1
  v.winterQuarter = qi === 0 || qi === 3 ? 1 : 0;
  const season = [1.12, 0.9, 0.95, 1.18][qi];
  const demand = 0.3 + (0.7 * (0.35 * v.awareness + 0.25 * v.customerTrust + 0.2 * v.customerExperience + 0.2 * v.marketInsight)) / 100;
  const priceEffect = 1 + (100 - v.priceIndex) * 0.015;
  const pressureEffect = 1 - v.competitivePressure / 150;
  const storeRev = v.stores * 0.75 * demand * priceEffect * pressureEffect * season * (1 + v.eventDemand);
  const online = f("online") ? (0.2 + (0.6 * v.customerTrust) / 100) * (f("finnish_cx") ? 1 : 0.5) * (1 + 0.1 * v.stores) * priceEffect * pressureEffect : 0;
  const b2b = v.b2bAccounts * 0.006;
  const equipmentRevenue = f("equipment_range") ? 0.12 * demand : 0;
  v.revenueQ = storeRev + online + b2b + v.serviceRevQ + equipmentRevenue;
  const onlineShare = v.revenueQ > 0 ? online / v.revenueQ : 0;
  v.grossMarginPct = 41 + (v.priceIndex - 100) * 0.5 + v.privateLabel * 0.15 - onlineShare * 4 - Math.max(0, v.competitivePressure - 30) * 0.05 - v.discountDrag;
  v.opexQ = v.stores * 0.07 * (v.rentLevel / 100) + v.headcount * 0.0095 * v.wageMult + v.fixedCostQ + v.oneOffQ;
  v.ebitQ = (v.revenueQ * v.grossMarginPct) / 100 - v.opexQ;
  v.cashFlowQ = v.ebitQ - v.capexQ;
  v.thansenShare = (v.revenueQ / 45) * 100;
  v.motonetShare = 38 - v.thansenShare * 0.6 + v.motonetDefense;
  v.biltemaShare = 24 - v.thansenShare * 0.3 + v.biltemaDefense;
  const target = v.stores * 0.5 + (f("online") ? 0.15 : 0);
  v.salesAttainment = target > 0 ? (v.revenueQ / target) * 100 : 100;
  v.dcLoad = 78 + v.stores * 2.2 + (f("online") ? 4 : 0) - (f("fi_dc") ? 22 : 0);
  v.homeService = 100 - Math.max(0, v.dcLoad - 85) * 2 + v.homeServiceBoost;
  v.termsAssurance = f("tes") ? 100 : f("agency_staff") ? 30 : 60;
  v.pamLeverage = f("tes") ? -1 : f("agency_staff") ? 1.2 : -0.3;
  v.workshopValue = f("b2b") ? (v.customerExperience - 45) / 20 + (f("finnish_cx") ? 0.8 : -1.5) + (v.marketInsight - 40) / 40 : -2;
  if (f("entity_branch") || f("entity_subsidiary")) v.legalReadiness = Math.max(v.legalReadiness, 40);
}

function close(s: WorldState) {
  const v = s.v;
  v.cumCash += v.cashFlowQ;
  v.capitalCommitted += v.capexQ;
  v.awareness = Math.min(100, Math.max(0, v.awareness * 0.97 + 3 * Math.sqrt(v.stores) + (s.flags.includes("online") ? 2 : 0)));
  v.competitivePressure *= 0.75;
  v.motonetDefense *= 0.85;
  v.biltemaDefense *= 0.85;
  v.discountDrag *= 0.5;
  v.homeServiceBoost *= 0.5;
  v.swedenProgress = Math.min(100, v.swedenProgress + (90 - v.swedenProgress) * 0.25 - v.stores * 0.4);
  v.executionCapacity = Math.min(100, v.executionCapacity + (65 - v.executionCapacity) * 0.15);
  if (v.dcLoad > 90) v.customerExperience = Math.max(0, v.customerExperience - (v.dcLoad - 90) * 0.3);
  v.capexQ = 0;
  v.oneOffQ = 0;
  v.eventDemand = 0;
}

export const thansenFinland: Scenario = {
  id: "thansen-finland",
  company: "Thansen",
  question: "How should Thansen enter the Finnish market, and what has to be true inside the company for it to work?",
  startQuarter: { year: 2027, q: 1 },
  vars,
  initial: {
    v: {
      stores: 0, headcount: 3, revenueQ: 0, grossMarginPct: 41, ebitQ: 0, cumCash: 0, capitalCommitted: 0,
      marketInsight: 25, decisionSpeed: 55, customerTrust: 30, customerExperience: 50, talentAccess: 22, executionCapacity: 60, legalReadiness: 20, alignment: 65, boardConfidence: 60,
      nordicControl: 90, fiAutonomy: 10, swedenProgress: 88, volumeBonus: 80, dcLoad: 78,
      awareness: 5, priceIndex: 100, competitivePressure: 5, thansenShare: 0, b2bAccounts: 0,
      capexQ: 0, oneOffQ: 0, fixedCostQ: 0.06, wageMult: 1, privateLabel: 10, eventDemand: 0, discountDrag: 0, serviceRevQ: 0,
      motonetDefense: 0, biltemaDefense: 0, motonetStaffLoss: 0, homeServiceBoost: 0, unionRelations: 50, rentLevel: 100,
    },
    flags: [],
  },
  actors,
  decisions,
  events,
  topics: {
    footprint: "Store footprint", competitive_price: "Competitor price reactions", customer_awareness: "Brand awareness", cash_budget: "Entry budget and cash",
    resource_strain: "Finland vs. the Swedish rollout", logistics: "Logistics from the Swedish DC", local_org: "Local organisation", decision_rights: "Decision rights between Nordic HQ and Finland",
    language: "Language of service and documentation", regulatory_product: "Product information rules", legal_entity: "Legal form in Finland", labour_law: "Collective agreements and labour law",
    talent: "Recruiting Finnish staff", incentives: "Incentive and bonus schemes", b2b: "Trade customers (workshops)", partner_contracts: "Binding partner contracts", online: "Online channel",
    governance: "Board governance", demand: "Seasonal demand",
  },
  records: [
    { id: "syn-board-2026-06", date: "2026-06", title: "Board minutes 06/2026", synthetic: true, topics: [
      { topic: "competitive_price", depth: "thorough", note: "Motonet will respond mainly through price matching" },
      { topic: "customer_awareness", depth: "thorough", note: "Low awareness in year one" },
      { topic: "footprint", depth: "thorough", note: "A regional cluster in the capital area is the leading option" },
      { topic: "labour_law", depth: "mentioned", note: "Collective-agreement obligations noted" },
      { topic: "demand", depth: "mentioned", note: "Tyre season peaks" },
    ] },
    { id: "syn-mgmt-2026-09", date: "2026-09", title: "Management team notes 09/2026", synthetic: true, topics: [
      { topic: "resource_strain", depth: "assumed_fine", note: "Finland can run alongside the Swedish rollout without delaying it" },
      { topic: "local_org", depth: "mentioned", note: "Country management to be decided later" },
    ] },
    { id: "syn-cfo-memo", date: "2026-09", title: "CFO memo on the entry budget", synthetic: true, topics: [{ topic: "cash_budget", depth: "thorough", note: "Entry budget, payback and stage gates" }] },
    { id: "syn-coo-memo", date: "2026-10", title: "COO note on logistics", synthetic: true, topics: [{ topic: "logistics", depth: "assumed_fine", note: "Finnish stores can be served from the Swedish DC" }] },
    { id: "syn-strategy-2026", date: "2026-03", title: "Strategy plan 2026–2028", synthetic: true, topics: [
      { topic: "footprint", depth: "thorough", note: "Store-led growth" },
      { topic: "online", depth: "mentioned", note: "Webshop as a complement" },
      { topic: "legal_entity", depth: "mentioned", note: "The board reserves stores, direct local hiring and employer-association membership for a registered branch or subsidiary" },
    ] },
  ],
  evidence: [
    { id: "fi-instructions", label: "Consumer product instructions", value: "KKV requires necessary user instructions in Finnish and Swedish. Product-specific exceptions include widely understood symbols.", kind: "public_fact", source: "https://www.kkv.fi/en/consumer-affairs/products/user-instructions/", asOf: "2026-11-29" },
    { id: "fi-employer", label: "Foreign employers", value: "Vero sets out reporting and social insurance duties for foreign employers, including those with no permanent establishment in Finland.", kind: "public_fact", source: "https://www.vero.fi/en/businesses-and-corporations/business-operations/foreign-business-in-finland/obligations_of_a_foreign_employe/", asOf: "2026-11-29" },
    { id: "fi-branch", label: "Branch registration", value: "A branch forms part of the foreign trader. PRH requires a start-up notification before branch operations begin.", kind: "public_fact", source: "https://www.prh.fi/en/companiesandorganisations/yrityksen_perustaminen/sivuliikkeen_perustaminen.html", asOf: "2026-11-29" },
    { id: "fi-commerce-agreement", label: "Commerce agreement", value: "The generally binding agreement sets minimum terms for covered work across the sector.", kind: "public_fact", source: "https://www.pam.fi/en/commerce-sector/", asOf: "2026-11-29" },
    { id: "thansen-net-revenue-fy2025", label: "Thansen net revenue FY2025", value: "DKK 3,113 million (+14 %)", kind: "public_fact", source: "https://via.ritzau.dk/pressemeddelelse/14921253/thansen-saetter-rekord-og-vokser-med-14-procent?lang=da", asOf: "FY2025" },
    { id: "thansen-store-footprint-may", label: "Thansen stores", value: "DK 86 · NO 53 · SE 33 (172)", kind: "public_fact", source: "https://via.ritzau.dk/pressemeddelelse/14921253/thansen-saetter-rekord-og-vokser-med-14-procent?lang=da", asOf: "2026-05" },
    { id: "thansen-se-target-2026", label: "Swedish target", value: "40 stores by end of 2026 (36 listed in Nov 2026)", kind: "public_fact", source: "https://www.thansen.se/butiker", asOf: "2026-11" },
    { id: "fi-city-passenger-cars", label: "Passenger cars", value: "Tampere 97,658 · Vaasa 34,018", kind: "public_fact", source: "https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__mkan/12nj.px/", asOf: "2025-12" },
    { id: "motonet-wd40-450ml", label: "Motonet member pricing", value: "WD-40 450 ml: 9.99 € regular, 6.99 € member offer", kind: "public_fact", source: "https://www.motonet.fi/tuote/wd-40-smartstraw-monitoimioljy-450-ml?product=60-8045", asOf: "2026-11" },
    { id: "puuilo-opening-investment", label: "Store opening investment (Puuilo)", value: "0.3 M€ capex + 1.5 M€ inventory; payback ~19 months", kind: "public_fact", source: "https://www.investors.puuilo.fi/files/documents/Puuilo%20Oyj%20H1_2025%20Puolivuotiskatsaus%20Johdon%20esitys.pdf#page=24", asOf: "H1 2025" },
    { id: "fi-commerce-b-year2-wage", label: "Commerce TES pay (group B, year 2)", value: "2,101 € / month", kind: "public_fact", source: "https://www.pam.fi/wp-content/uploads/2025/05/Kaupan-alan-taulukkopalkat-1.8.2026-30.4.2027.pdf", asOf: "2026-08" },
    { id: "fi-winter-tyres", label: "Winter tyre period", value: "1 Nov – 31 Mar when conditions require", kind: "public_fact", source: "https://www.traficom.fi/fi/autoilijat/vinkkeja-liikenteeseen/auton-kesa-ja-talvirenkaat", asOf: "2026-11" },
    { id: "syn-entry-policy", label: "Board mandate on local commitments", value: "The fictional strategy plan reserves direct hires, stores and employer-association membership for a registered Finnish operation.", kind: "synthetic_internal" },
    { id: "syn-records", label: "Leadership records", value: "Board 06/2026, management 09/2026, CFO and COO memos, strategy plan", kind: "synthetic_internal" },
    { id: "m-store", label: "Mature store revenue", value: "≈ 0.5 M€ / quarter at full awareness (Thansen ≈ 2.4 M€ / store / year at home)", kind: "model_assumption" },
    { id: "m-margin", label: "Gross margin", value: "41 % at price parity; −0.5 pt per index point below Motonet", kind: "model_assumption" },
    { id: "m-market", label: "Target market", value: "≈ 45 M€ / quarter in the capital area and Tampere", kind: "model_assumption" },
    { id: "m-dc", label: "Swedish DC", value: "≈ 78 % loaded before Finland; strained above 85 %", kind: "model_assumption" },
  ],
  model,
  close,
  medoidVars: ["cumCash", "revenueQ", "alignment", "customerTrust"],
  headline: ["stores", "revenueQ", "grossMarginPct", "ebitQ", "cumCash", "capitalCommitted"],
  tensionCost: [{ path: "alignment", value: -2.5 }, { path: "decisionSpeed", value: -1.5 }],
  notice: "Hypothetical entry. Public facts are sourced; internal leadership records are synthetic and labelled as such. Percentages count simulated runs. Event rates and actor responses in this scenario are modelling assumptions.",
};
