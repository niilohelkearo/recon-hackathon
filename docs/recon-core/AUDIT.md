# Audit of the previous demo (PROMPT_NIGHT_FINAL §0.1)

Audited 29.11.2026 03:00–03:30 on branch `akseli/sim-continue` @ `5333004` (PU3 UI, PU4 reverted).
`npm run typecheck`, `npm test` (537 tests) and `npm run build` all pass, so the problems are not crashes.
They are in the product logic and the architecture.

## What was wrong

| # | Problem | Where | Consequence |
|---|---|---|---|
| 1 | **The decision space is physical and cost-based.** Every decision is a combination of 13 levers whose handlers change store counts, capex, cost multipliers and `managementLoad`. "Hire a country manager" = `managementLoad −0.2` + a salary. Language, legal form, collective agreements and governance do not exist. | `src/engine/schemas/move.ts`, `src/engine/model/levers.ts` | Intangible decisions cannot change who reacts, what becomes feasible or what the next options are (§2A). |
| 2 | **Follow-up decisions are free text, parsed by regex** into those levers. The Analyst's "experiments" are hard-coded strings per theme. | `agents/defs/analyst.ts` `parseMoveText`, `learning/analyst.ts` `EXP` | The next options do not come out of the world state; the same 10 strings return in every situation. |
| 3 | **The user must pick one of 3 futures after every decision.** The tree alternates Decision → 3 Futures → pick → Decision. | `orchestrator/runRound.ts`, `screens/Explore.tsx`, PU4 `Simple.tsx` | The game becomes "choose a story" instead of "explore a decision" (§4 forbids the forced pick). PU4 made it worse: no numbers, no causes, so nothing connected a decision to its consequences. |
| 4 | **The company is one actor.** Internal departments are reaction options of a single stakeholder list; incentives are text fields that only feed the narrative. | `agents/defs/actors.ts`, `data/countries/FI` | No internal tensions arise from a decision, and incentives do not drive behaviour (§2B). |
| 5 | **A/B leadership profiles are a mandatory UI concept.** | `data/org/thansen.json` `profiles`, Setup/Explore | §1.1 forbids it in the normal flow. |
| 6 | **Too much machinery for a 1-day demo:** 22 600 lines, 13 agents, three overlapping layers (PROMPT → U1–U11 → T0–T10 → PU2 → PU3), mock LLM prompts that pretend to be agents. | whole `src/engine` | Every product change touches 10 files; the PU3/PU4 iterations only re-skinned the UI because the core could not be changed safely overnight. |

## Choice of starting point

- **Kept from `akseli/sim-continue`:** the toolchain (Vite + React 19 + TS + Vitest), design tokens, fonts, static-site build (`base: './'`), Cloudflare Pages Function wrapper, the research evidence (`research/recon-finland/evidence.json`) and the synthetic org records as raw material.
- **Not built on:** the old engine (`src/engine`), its API (`src/api`) and its UI (`src/app/screens`). No earlier iteration fixes problems 1–4 either: all of them share the same lever engine and the forced 3-world pick. So the product core is **rewritten** as a small, data-driven module `src/recon/` and becomes the app.
- **Recoverable:** the previous product is the branch `akseli/sim-continue` (and `main` for the earlier state). The legacy code is still in the tree, untouched and still tested, but the app no longer imports it. It can be deleted in one commit once the team accepts the new core (see HANDOFF).
