// Development fixture for the cinematic UI until engine/stage.ts lands (Task 1). Shapes = engine/stageTypes.ts.
// `mockStage(step, chosenId)` returns a plausible StageView; the UI's adapter swaps it for the real stageView.
import type { StageDecision, StageView } from "../engine/stageTypes";

const POOL: Omit<StageDecision, "weight">[] = [
  { id: "fi_branch", title: "Register a Finnish branch (sivuliike)", category: "legal", summary: "A branch of the Danish company: fastest legal presence, parent liable.", realisation: 0.86, basis: "model", suggested: true, reason: "Five options are blocked until a legal presence exists", frictions: ["legal"] },
  { id: "hire_cm", title: "Hire Finnish country manager", category: "people", summary: "A local leader with own P&L and decision rights.", realisation: 0.64, basis: "model", suggested: true, reason: "Local decisions slow down without a leader on the ground", frictions: ["talent", "internal"] },
  { id: "fi_service", title: "Build Finnish-language customer service", category: "language", summary: "Finnish support, documentation and webshop copy.", realisation: 0.71, basis: "model", suggested: false, frictions: ["language", "talent"] },
  { id: "3pl", title: "Contract a Finnish 3PL warehouse", category: "physical", summary: "Outsourced warehouse near Helsinki, 2-day delivery.", realisation: 0.78, basis: "model", suggested: false, frictions: ["stakeholder", "legal"] },
  { id: "own_log", title: "Launch own logistics operations", category: "physical", summary: "Own DC in Finland: control, but slow and capital heavy.", realisation: 0.41, basis: "assumption", suggested: false, frictions: ["capacity", "talent"] },
  { id: "nordic_hub", title: "Consolidate Nordic hubs", category: "physical", summary: "Serve Finland from the Swedish DC.", realisation: 0.58, basis: "model", suggested: false, frictions: ["internal", "capacity"] },
  { id: "tes", title: "Join the commerce collective agreement (TES)", category: "legal", summary: "Predictable labour terms and union relations.", realisation: 0.9, basis: "empirical", suggested: false, frictions: ["legal", "stakeholder"] },
  { id: "english_only", title: "Operate in English only", category: "language", summary: "Lower cost, but trust and conversion suffer.", realisation: 0.8, basis: "assumption", suggested: false, frictions: ["language", "market"] },
];

const WEIGHTS = [1, 0.82, 0.66, 0.52, 0.4, 0.3, 0.2];

export function mockStage(step: number, chosen: { id: string; title: string } | null, offered: { id: string; title: string }[] = []): StageView {
  const rot = POOL.slice(step % POOL.length).concat(POOL.slice(0, step % POOL.length)).filter((d) => d.id !== chosen?.id);
  const decisions = rot.slice(0, 6).map((d, i) => ({ ...d, weight: WEIGHTS[i] }));
  return {
    nodeId: `mock${step}`,
    quarterLabel: `Q${((step + 1) % 4) + 1} 2027`,
    current: chosen ? { title: chosen.title, decisionIds: [chosen.id] } : null,
    question: "Should Thansen enter Finland, and how?",
    company: "Thansen",
    previousOptions: offered.filter((o) => o.id !== chosen?.id).slice(0, 4),
    decisions,
    blocked: [
      { id: "pilot_stores", title: "Open 2 pilot stores", category: "physical", why: ["Needs a Finnish legal entity or branch"] },
      { id: "b2b", title: "Launch B2B fleet sales", category: "commercial", why: ["Needs a local leader", "Needs Finnish-language service"] },
    ],
    threats: {
      items: [
        { key: "t_nordic_pull", title: "Nordic management pulls local decisions back to HQ", kind: "reaction", stakeholder: "leadership", frictions: ["internal"], share: 0.42, basis: "model", severity: 0.9, why: "Their bonus rewards control of the Nordic P&L", signal: "Finnish decisions start appearing on the Nordic agenda", worldViewIds: ["wv_slow"] },
        { key: "t_talent", title: "No Finnish-speaking store managers available", kind: "event", stakeholder: "employees", frictions: ["talent", "language"], share: 0.31, basis: "model", severity: 0.7, why: "Retail labour market in Uusimaa is tight", worldViewIds: ["wv_labour"] },
        { key: "t_motonet", title: "Motonet launches member prices against the entry", kind: "reaction", stakeholder: "competitors", frictions: ["market"], share: 0.55, basis: "model", severity: 0.6, why: "Incumbent defends its home market", signal: "Member-price campaigns in Motonet newsletters", worldViewIds: [] },
        { key: "b_rights", title: "Decision rights are never discussed in the records", kind: "blindspot", stakeholder: "leadership", frictions: ["internal"], basis: "assumption", severity: 0.5, why: "Not in records", worldViewIds: [] },
        { key: "w_strike", title: "Logistics strike in Sweden stops the shared DC", kind: "wildcard", stakeholder: "suppliers", frictions: ["stakeholder"], share: 0.03, basis: "assumption", severity: 0.4, why: "Finland depends on one DC", worldViewIds: ["wv_labour"] },
      ],
      worldViews: [
        { id: "wv_reg", kind: "regulatory", title: "Regulatory scenario A: Stricter consumer-data rules", summary: "GDPR enforcement tightens; loyalty data needs a Finnish processor agreement.", share: 0.22, basis: "assumption", raises: ["b_rights"] },
        { id: "wv_labour", kind: "labour", title: "Labour market B: Tight retail talent in Uusimaa", summary: "Unemployment falls, TES pay round lands high.", share: 0.38, basis: "model", raises: ["t_talent", "w_strike"] },
        { id: "wv_slow", kind: "macro", title: "Macro scenario C: Slow consumer recovery", summary: "Car-parts demand flat; cash discipline tightens at HQ.", share: 0.4, basis: "model", raises: ["t_nordic_pull"] },
      ],
    },
    analysis: {
      headline: step === 0 ? "Nothing can open in Finland before a legal presence exists." : "The local leader creates speed, and a tension with Nordic management.",
      notPossibleYet: [
        { title: "Open 2 pilot stores", why: "Needs a Finnish legal entity or branch" },
        { title: "Launch B2B fleet sales", why: "Needs a local leader and Finnish service" },
      ],
      keepInMind: [
        { text: "Nordic management loses decision rights if a country manager arrives.", tag: "RISK", records: "Your records: never discussed" },
        { text: "The board assumes Finland runs alongside Sweden without extra people.", tag: "WEAK SPOT", records: "Your records: assumed fine (Board 14.10.)" },
        { text: "Finnish-language service doubles webshop conversion in the model.", tag: "OPPORTUNITY" },
      ],
    },
    data: {
      assumptions: [
        { text: "A branch can employ in Finland without a subsidiary", basis: "empirical" },
        { text: "Country-manager search takes 1–2 quarters", basis: "assumption", decisionId: "hire_cm" },
      ],
      stakeholderEffects: [
        { who: "Nordic management", stakeholder: "leadership", effect: "Loses decision rights, resists", direction: -1 },
        { who: "Workshops", stakeholder: "partners", effect: "Interested if Finnish service exists", direction: 1 },
        { who: "PAM (union)", stakeholder: "employees", effect: "Neutral unless TES is avoided", direction: 0 },
      ],
      reasoning: ["Branch registered → hiring possible", "Country manager hired → local speed +12", "Nordic management loses rights → tension"],
      numbers: [
        { label: "Cash used", value: "€1.4M", p10: "€1.1M", p90: "€1.9M", basis: "model" },
        { label: "Stores", value: "0", basis: "model" },
        { label: "Decision speed", value: "54", p10: "47", p90: "61", basis: "model" },
      ],
      method: "160 seeded runs of one quarter; the representative (medoid) run is shown, the others feed the threats.",
      sources: [{ id: "s1", label: "PRH: registering a branch", value: "Branch is part of the foreign trader", kind: "public_fact", source: "https://prh.fi" }],
    },
  };
}
