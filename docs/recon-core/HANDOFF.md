# HANDOFF — PROMPT_NIGHT_FINAL (branch `akseli/night-final`)

Last updated: 29.11.2026 ~04:30 (Claude, session 1). Status: **engine R1–R6 done and tested; UI (R7) in progress.**

## Done
- Spec copied verbatim: `PROMPT_NIGHT_FINAL.md`. Audit + starting point: `docs/recon-core/AUDIT.md`.
- Architecture, milestones R1–R8, acceptance tests: `docs/recon-core/ARCHITECTURE.md`.
- Engine `src/recon/engine/` (company-agnostic, deterministic, ~1 s for a 5-step walk):
  types, state/RNG/effects/conditions/utility, incentive-driven actors + tension detection, step (160 seeded runs → medoid),
  Analyst (coverage from meeting records → ≤ 3 insights, suggested options, unlockers), tree (decide, changeDecision with replay,
  stressTest, compare), preview (who is affected, via which incentives).
- Scenario `src/recon/scenarios/thansen-finland.ts`: 21 decisions in 6 categories (physical, people, language, legal, governance,
  commercial), 11 actors (6 internal), 5 events, 5 synthetic records, sourced public facts.
- Tests `src/recon/__tests__/core.test.ts` (17, all green). CLI: `npx tsx scripts/recon-sim.ts fi_branch hire_cm pilot_stores continue`.

## In progress
- R7 desktop UI in `src/recon/ui/` (tree | situation | analyst + next decision), wired as the app entry.

## Next steps (in order)
1. R7 UI (layout in ARCHITECTURE §6). 2. Browser check of the click path. 3. Publish the static demo. 4. R8 docs.

## How to verify
`npm ci && npm run typecheck && npx vitest run src/recon && npm run build`
