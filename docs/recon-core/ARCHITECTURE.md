# ReCon core: architecture and frame for further work (PROMPT_NIGHT_FINAL)

This is the binding design for the product in `src/recon/`. It turns `PROMPT_NIGHT_FINAL.md` into concrete
structures. Another AI continuing the work should read, in order: this file → `PROGRESS.md` `## HANDOFF`
→ `docs/recon-core/AUDIT.md` → the code in `src/recon/`.

**One sentence:** leadership takes a decision (physical, people, language & culture, legal & admin or commercial);
the engine applies it to a multidimensional world (numbers + capabilities + actors + tensions + legal flags),
lets every relevant actor react from its own incentives, runs the same quarter many times with sampled
uncertainty, settles on the most representative run, and the Analyst tells leadership what in that result
matters for *this* company, given what its meeting records already cover.

## 1. Principles (each one is a test somewhere)

1. **No forced world pick.** One decision → one settled state (the medoid run). The other runs are used only to
   measure risks, uncertainty and opportunities. The user can *optionally* open a stress-test branch where a
   specific risk happens.
2. **Intangible decisions are first-class.** They change capabilities, actor incentives, actor existence,
   legal flags and feasibility of later decisions, and through them the numbers. Never just a cost line.
3. **Behaviour comes from incentives.** An actor's reaction is chosen by evaluating its own utility
   (weights over the variables it can see). Changing an incentive (e.g. the sales bonus) changes behaviour.
   Text is generated *from* the chosen reaction, never the other way round.
4. **Tensions are detected, not scripted.** An internal tension exists when a decision (or an internal actor's
   reaction) moves one internal actor's utility up and another's down beyond a threshold. No conflict → no
   tension. Earlier decisions landing and external moves do not create tensions by themselves.
5. **Numbers come from formulas** (`model.ts`), capabilities feed them. The LLM (optional, not used in the
   demo) may only write prose.
6. **Honest likelihoods.** Every likelihood shown is either `share of simulated runs` (basis `model`) or a
   base rate with a source (basis `empirical`), or an `assumption`. The label is always visible.
7. **Relevance over volume.** The Analyst shows at most 3 insights per decision, ranked by
   impact × likelihood × (1 − coverage in the meeting records). Missing documentation lowers coverage only
   to "not in records", never to "leadership doesn't know".
8. **Company-agnostic engine.** All Thansen/Finland content lives in `src/recon/scenarios/`. The engine
   (`src/recon/engine/`) contains no company, country or actor names (tested by grep).
9. **Deterministic and offline.** Seeded RNG; same seed + same decisions = same result. No network, no API
   credits.

## 2. Data model (`src/recon/engine/types.ts`)

```
Scenario            = company, question, quarters, initial WorldState, actors[], decisions[], events[],
                      records[] (meeting minutes), evidence[], topics[], signals[]
WorldState          = { quarter, metrics, caps, flags, actors: Record<id, ActorState>, pending[], log[] }
  metrics           = stores, headcount, revenueQ, grossMarginPct, opexQ, ebitQ, cumCash, capitalAtRisk, b2bShare
  caps (0..100)     = marketInsight, decisionSpeed, customerTrust, customerExperience, talentAccess,
                      executionCapacity, legalReadiness, alignment, boardConfidence
  flags             = string set: entity_branch, entity_subsidiary, tes, finnish_cx, decision_rights, ...
  ActorState        = { active, stance (−2..+2), incentives (weights), memo, lastReaction }
ActorDef            = { id, name, group: internal|external, influence, observes: paths[], incentives: {path, weight}[],
                      targets?: {path, value}[] (aspiration levels), reactions: ReactionDef[], activeWhen? }
ReactionDef         = { id, label, effects: Effect[], cost, when?: Cond, why (template) }
DecisionDef         = { id, title, category: physical|people|language|legal|commercial|governance,
                      summary, requires: Cond[], excludes?: flag[], effects: Effect[], topics[], leadQuarters,
                      assumptions[] }
Effect              = { path, op: add|mul|set, value | range [min,max], delay?, note }
                      path ∈ metrics.* | caps.* | flags.* | actors.<id>.active | actors.<id>.incentives.<path>
EventDef            = { id, title, rate per quarter, basis: empirical|model|assumption, source?, when?, effects, topics[] }
MeetingRecord       = { id, date, title, synthetic: true, topics: {topic, depth: thorough|mentioned|assumed_fine}[] }
TreeNode            = { id, parentId, decisionId|null, kind: decision|continue|stress, state, step: StepResult }
StepResult          = { settled state, runs summary, reactions, tensions, risks[], opportunities[], insights[], nextOptions[] }
```

## 3. One decision step (`engine/step.ts`)

```
step(scenario, parent, decisionId | "continue", seed):
  0. feasibility(decision, parent.state)  -> blocked reasons (shown in the picker, step refuses)
  for run r in 1..N (N = 160, seed = hash(seed, parent.id, decisionId, r); common random numbers per parent):
    1. apply decision effects (ranges sampled; delayed ones go to pending)
    2. quarter += 1; fire due pending effects
    3. model(): recompute metrics from caps + stores + price + pending openings
    4. actors wave 1: every active actor scores each reaction by Δ(own utility) − cost (+ noise);
       reacts with softmax over [do nothing, reactions] if its pressure (|Δutility| from step 1–3 or
       an unmet target) exceeds its threshold
    5. actors wave 2: actors react to wave-1 changes (max 2 waves)
    6. events: roll each EventDef with its rate (modified by `when`)
    7. tensions: pairwise internal-actor utility deltas (gain vs loss on shared variables) -> Tension[];
       a tension costs alignment/decisionSpeed every quarter until resolved by a decision or a changed incentive
    8. model() again -> run outcome
  9. aggregate runs: medoid run (closest to the median on cumCash, revenueQ, alignment, customerTrust)
     becomes the settled state; risk/opportunity = reaction/event/tension that occurs in ≥ 8 % of runs,
     with share, impact (Δ cumCash, Δ caps vs runs without it), basis, driver actor, signal to watch
 10. analyst(): insights + next options (see §5)
```

## 4. Decision tree (`engine/tree.ts`)

- Nodes are states after a decision (or "continue one quarter"). Children of a node = alternative decisions
  taken from the same state. Nodes are immutable.
- **Change an earlier decision:** `branch(tree, nodeId, newDecisionId, {replay: true})` creates a sibling of
  `nodeId` and re-applies the later decisions of the old path in order (skipping infeasible ones, with a note).
  This answers "what if we had done B instead of A?" for the whole path.
- **Stress test (optional):** `stress(tree, nodeId, riskId)` creates a sibling where the run that contains the
  risk is settled instead of the medoid.
- **Compare:** `compare(a, b)` → metric and capability deltas, tensions present in one path only, risks
  that differ, decisions that differ.

## 5. Analyst (`engine/analyst.ts`)

- Candidate findings: risks, opportunities, tensions, blocked decisions, capability gaps
  (cap < 35 that a decision depends on).
- `coverage(topic)` from the meeting records: thorough 0.8, mentioned 0.45, assumed_fine 0.1 (an explicit
  "this will be fine" is the most valuable to challenge), not in records 0.3.
- `score = impact × likelihood × (1 − coverage)`; take top 3 with topic diversity.
- Each insight: headline, why it matters (driver chain), "your records" line (e.g. "price reactions: 3 meetings;
  decision rights in Finland: not in the records"), basis label, signal to watch, and the decisions that address it.
- `addressedBy` is **directional and computed with the model** (`addresses()`): a decision addresses a reaction
  if it lowers that reaction's choice share by > 15 pts, an event if it removes the event's precondition, a
  tension if it reduces either side's unmet targets. Topic overlap alone never counts.
- Suggested options (★, max 3): the decisions that address the top findings; if nothing is pressing, the
  decisions the last move made possible, ranked by how little the records cover their topics.

## 6. UI (`src/recon/ui/`, desktop only, min width 1200 px)

```
┌ top bar: ReCon · company · strategic question · quarter · "synthetic leadership records" ───────────┐
│ DECISION TREE (280px) │ SITUATION (flex)                          │ ANALYST (400px)                 │
│ start                 │ headline: what happened this quarter      │ tabs: Insights | Threats | Data │
│ ├ Q1 Register branch  │ numbers strip (Δ vs parent)               │ 3 insights with "your records"  │
│ │ └ Q2 Hire CM  ●     │ capability bars (Δ)                       │                                 │
│ └ Q1 Open 2 stores    │ actors: stance + why (from incentives)    │ NEXT DECISION                   │
│   (change / compare)  │ internal tensions                         │ category filter, suggested ★,   │
│                       │ causal log of the quarter                 │ blocked with reason, preview,   │
│                       │                                           │ Decide · Continue one quarter   │
└───────────────────────┴───────────────────────────────────────────┴─────────────────────────────────┘
```
Compare opens as a full-width overlay of two selected nodes.

## 7. Milestones and acceptance tests (status 29.11. 09:00: R1–R7 done, R8 docs done; see HANDOFF for what is left)

| M | Scope | Acceptance (vitest unless noted) |
|---|---|---|
| R1 | types, RNG, conditions, effects, model | effects apply with delay; model is deterministic |
| R2 | actors + incentives + tensions | changing an incentive weight changes the chosen reaction; a decision with no internal conflict creates no tension; hiring a country manager without decision rights creates a tension with Nordic management |
| R3 | step + Monte Carlo + aggregation | same seed → same result; medoid is an actual run; risks carry share + basis |
| R4 | feasibility + legal gating | store opening is blocked without a Finnish entity; B2B programme blocked without Finnish customer interface |
| R5 | analyst + meeting records | an uncovered topic outranks an equally large thoroughly discussed one; ≤ 3 insights |
| R6 | tree: branch, replay, stress, compare | replay re-applies later decisions; infeasible ones skipped with a note |
| R7 | desktop UI | `npm run build` passes; end-to-end click path in a browser (see HANDOFF) |
| R8 | docs, demo link, handoff | PROGRESS HANDOFF current |

## 8. Extension points (not built, in priority order)

1. Optional LLM narrator: `src/recon/engine/narrate.ts` interface `narrate(step) → prose`; mock = templates.
   A live implementation may only rewrite text fields, never numbers or choices.
2. Free-text decisions: map text → nearest `DecisionDef` (+ parameters) and show the mapping before running.
3. More scenarios: a new `src/recon/scenarios/<id>.ts` with the same shape (e.g. Vireon from `data/vireon-data`).
4. Live research (Firecrawl) feeding `evidence[]`; signal monitor for the chosen path (Maritime challenge).
