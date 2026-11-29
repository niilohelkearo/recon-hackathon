# PROMPT_UPDATE_3.md — How future worlds are chosen and how a chosen world settles

**Precedence:** `AGENTS.md` > **this file** > `PROMPT_UPDATE_2.md` > `PROMPT_UPDATE.md` > `PROMPT.md`.
Adapt existing code (U4 scenario selection, `chooseWorld`), do not rebuild. Everything not changed here stays in force.

**Principle:** we do not show the most likely futures. We show the futures in which leadership would decide differently, and the signal that tells which one they are in.

---

## W1. A world = a cluster of trajectories with the same cause (overrides U4 step 8 clustering)
- Tag every sampled trajectory with the mechanism ids (Otto, U4 step 3) that fired in it.
- Cluster key = `dominantMechanismId + sign(cash delta) + sign(gross margin delta)`. Do NOT cluster on KPI distance (no k-means). Same numbers, different cause = different worlds; same cause, slightly different numbers = same world.
- Store per cluster: `simShare`, member trajectory ids, KPI ranges (p10–p90), mechanisms.

## W2. Slot rules (overrides U4 step 4 defaults)
- **Eligibility:** cluster `simShare >= minWorldShare` (default 0.07) and no trajectory rejected by Justus (U7).
- **Baseline** = largest eligible cluster.
- **Critical Risk** = eligible cluster with the worst robustness score (cumulative cash + capital at risk), share >= 0.10 preferred (not the 1 % tail).
- **Discovery** = eligible cluster whose dominant mechanism is NOT in Baseline; prefer chains crossing internal <-> external actors, or an upside/opportunity.
- **Diversity:** greedy max-min. After Baseline, each next pick maximises `score x (1 - Jaccard(mechanisms, alreadyPicked))`. Slots are flexible: two distinct risks may replace Discovery if Discovery is weak.
- **Leo test (decision-relevance):** for each candidate, Leo's next-move postures (cheap: from mechanism -> posture mapping in code, LLM not required). If two candidates lead to the same posture set, merge them and pick the next candidate.

## W3. Every world has a recognition signal
Add to `WorldNarrative`: `recognitionSignal: { signal, source, threshold, expectedBy /* quarter */ }` = the earliest real-world signal that tells leadership they are heading into this world. Unchosen worlds are stored as **contingencies** (with their signal); branching points are **decision points**. These feed the Outputs (signals to watch, contingencies, decision points).

## W4. Settle the chosen world (extends `chooseWorld`, new code in `src/engine/world/settle.ts`)
After the user picks a world, run `settleWorld(parentNode, world)` — all code except the two existing LLM calls:
1. **Collapse:** take the cluster **medoid trajectory** (most representative real trajectory), NOT the average. The state model applies its effects -> exact KPIs. Cluster spread is stored as `kpiRanges`.
2. **Sort everything into four buckets:**
   - `committed: Commitment[]` — binding facts (leases, capex spent, contracts, announced prices). Stay in force (U7).
   - `pending: { event, dueQuarter, source, actorId? }[]` — delayed consequences queue (store opens Q3, competitor campaign starts Q2, board review Q4).
   - `actorStates: Record<actorId, { stance, stanceChange, memo, relationship }>` — e.g. Motonet `defensive -> aggressive`.
   - `openUncertainties: Assumption[]` — not yet resolved.
3. **Advance time:** `quarter += 1`; fire `pending` events whose `dueQuarter` is reached (apply via state model, log in causal timeline); macro/surprise roll with the node seed (common random numbers, U6).
4. **Update tripwires:** status `ok / approaching / breached` per tripwire.
5. **Detect decision pressure (code):** create `pressures[]` from: KPI threshold crossed (margin < target, cash < board limit), actor stance change, pending event due next quarter, Opportunity Engine output, breached tripwire. Each `{ question, trigger, urgency: high|med|low, relatedActorIds }`. Keep top 2.
6. **LLM (existing 2 calls, no more):** Ella = memos + digest + assumption register. Leo (+ Albert note in the same call) = phrase the top pressure as a concrete question and give 3 moves aimed at that pressure (different postures) + `no intervention` + free text.
7. Create the child node (immutable parent; `pathPlausibility = parent x simShare`).
- Ignored pressures carry over to the next round with `urgency` raised one step.

## W5. Schema (add to `src/engine/schemas/world.ts`)
```ts
SettledWorldState {
  quarter, kpis, kpiRanges,
  committed: Commitment[],
  pending: { id, event, dueQuarter, source, actorId? }[],
  actorStates: Record<string, { stance, stanceChange?, memo, relationship }>,
  openUncertainties: Assumption[],
  tripwires: { id, status: "ok"|"approaching"|"breached" }[],
  pressures: { id, question, trigger, urgency, relatedActorIds }[],
  digest: string
}
```

## W6. UI: "Situation report" screen (between world pick and next decision)
Header `SITUATION Q2/2027`. Sections: 1) What happened (Albert, 2–3 sentences) 2) KPIs now + delta vs parent (mono) 3) Committed / pending timeline by quarter 4) Actor stance chips (changes highlighted, e.g. red arrow on Motonet) 5) Tripwire status 6) **Decision ahead**: the pressure question + Leo's 3 moves + no intervention + free text. Button "Decide" returns to the decision board.

## W7. Tests
- clustering uses mechanisms, not KPI distance; two same-mechanism trajectories land in one cluster
- selection returns Baseline + Critical Risk + one other, all >= minWorldShare, pairwise Jaccard < 1
- settle uses the medoid (an actual trajectory id), not averages
- committed items persist in the child node; pending events fire exactly at dueQuarter
- pressures are generated from a crossed threshold and a stance change; ignored pressure escalates
- chooseWorld stays <= 2 LLM calls; mock mode works offline
