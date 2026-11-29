# HANDOFF — PROMPT_NIGHT_FINAL (branch `akseli/night-final`)

Last updated: 29.11.2026 10:00 (Claude, session 1; bubble UI added, §6). **Status: working end to end. Engine, scenario, desktop UI, tests and docs are done.
What is left is listed below in priority order, each with an acceptance check.**

Read in this order: this file → `docs/recon-core/ARCHITECTURE.md` (binding design) → `PROMPT_NIGHT_FINAL.md` (spec, Finnish)
→ `docs/recon-core/AUDIT.md` (why the old demo was replaced) → code in `src/recon/`.

## 1. Where things are

| What | Where |
|---|---|
| Spec (verbatim) | `PROMPT_NIGHT_FINAL.md` |
| Engine (company-agnostic) | `src/recon/engine/` — `types` · `state` (RNG, effects, conditions, utility) · `actors` (incentive-driven choice, tension detection) · `step` (Game Director: waves, events, 160 seeded runs → medoid) · `analyst` (relevance, directional suggestions) · `tree` (decide, changeDecision + replay, stressTest, compare) · `preview` |
| Scenario data | `src/recon/scenarios/thansen-finland.ts` (21 decisions in 6 categories, 11 actors, 5 events, 5 synthetic records, sourced facts, model formulas) |
| Desktop UI | `src/recon/ui/` (`App.tsx` state, `panels.tsx` tree / situation / analyst / decide / compare, `recon.css`), entry `index.html` → `src/recon/ui/main.tsx` |
| Tests | `src/recon/__tests__/core.test.ts` (18 acceptance tests R1–R6); the 536 legacy tests still pass |
| CLI | `npx tsx scripts/recon-sim.ts fi_branch hire_cm pilot_stores continue` |
| Demo | Claude artifact "ReCon — Strategic decision explorer (night final)": https://claude.ai/artifact/2qn5Dys29HWSK5iPtmGoAa (owner-only until shared) |
| Legacy (frozen, not imported by the app) | `src/engine`, `src/api`, `src/app` (except `src/app/styles`, still used), `functions/` — previous product on branch `akseli/sim-continue` |

## 2. How the spec is covered

| Spec | Implementation |
|---|---|
| §0 audit, starting point | `AUDIT.md`: 6 problems; core rewritten, toolchain/design/data kept, old version recoverable |
| §1 desktop, minimal, no forced world pick, no A/B profiles | 3-column desktop layout (min 1200 px). One decision → one settled state (medoid run); the other runs feed threats and shares. One set of leadership records, no profile choice |
| §2A intangible decisions are first-class | People/HR, language & culture, legal & contracts and governance decisions change capabilities, actor incentives (`actor:<id>.w.<var>`), actor existence (`actor:<id>.active`), flags that gate later decisions (entity → hiring and stores; talent → Finnish service; local leader + Finnish service → B2B; exclusive contract → rules out own service) and, through capabilities, the numbers. Shares are labelled Model / Empirical / Assumption |
| §2B internal tensions from incentives | 6 internal actors with utility weights and targets; reactions chosen by own-utility gain (softmax); tensions detected pairwise (gain vs loss), cost alignment and speed each quarter, fade when resolved; `margin_bonus` and `shared_targets` change incentives and therefore behaviour (tested) |
| §2C agents at the right granularity | Key actors individual (Motonet, Biltema, board, CFO, Nordic management, country manager, sales, logistics), groups (workshops, landlords, PAM), aggregate demand in formulas. Game Director = `step.runQuarter`; Analyst = `analyst.ts` |
| §3 meeting records | Synthetic records with topic depth (thorough / mentioned / assumed fine); relevance = impact × likelihood × (1 − coverage); "not in records" ≠ unknown (0.3); every insight shows a "Your records" line |
| §4 tree | Nodes = states after decisions; change any earlier decision → sibling branch with replay of the later decisions (infeasible ones skipped with a note); optional stress test of a risk; compare two nodes |
| §5 test + docs | Acceptance tests, browser click path checked (decide → continue → change with replay, no console errors), docs here |

## 3. Known limitations (honest list)
- Numbers come from a simple quarterly model with stated assumptions (`evidence` kind `model_assumption`), not calibrated; no backtest yet.
- Shares are frequencies over 160 seeded runs of one quarter; risks that build over several quarters show up only when they happen.
- `addresses()` is evaluated on the settled end state of the quarter; a reaction that only arises mid-quarter can be missed.
- Event rates are assumptions except the TES pay round; the product-information rule (Tukes) is an assumption to verify.
- No free-text decisions and no LLM (deliberately: zero API cost). The previous lever engine had both.
- Data protection (GDPR) and authority permits are not yet modelled as decisions.
- The tree is kept in the viewer's browser (localStorage); nothing is shared between devices.
- The agentchat coordination tool (AGENTS.md) could not run in this session (no `gh` credentials); work was isolated on this branch and pushed through the GitHub API instead.

## 4. Next steps for the next AI (priority order)
1. **Open a PR `akseli/night-final` → `main`** (AGENTS.md: never push to main). Check: CI green.
2. **Public demo:** `npm run build`, publish `dist/` to GitHub Pages (`akseliikonen/recon-hackathon-akseli`, branch `gh-pages`) or Cloudflare Pages; add the link to `DEMO.md`. Check: page loads, first decision works, no console errors.
3. **Pitch / write-up path (Atenos hub, deadline Sun 15:00).** A 3-minute path that shows the spec:
   Start (Analyst: 5 options blocked by the missing legal entity) → *Register a branch* → *Hire a country manager*
   (tension with Nordic management, the Nordic HQ pulls decisions back; the records never discuss decision rights) →
   *Agree decision rights* (tension resolves, keep-control disappears) → *Open 2 pilot stores* → *Continue*
   (Motonet member prices; the records already cover that, so it ranks low) → change the hire decision to
   *Join the commerce TES* or *Run from the Nordic HQ* and compare the two paths.
4. **Data protection and permits:** add 1–2 legal decisions (e.g. a data-processing agreement for loyalty data with a Finnish 3PL)
   and an event for permit delays. Check: a test that a store opening can be blocked or delayed by it.
5. **Directional suggestions over runs:** evaluate `addresses()` on the runs where the occurrence happened (keep each run's
   pre-reaction state in `step`). Check: suggestions unchanged on the demo path, better on multi-quarter risks.
6. **Assumption register:** turn the records' `assumed_fine` notes into assumptions and show which simulated runs break them
   (e.g. "Finland runs alongside Sweden" breaks when Nordic management pulls back). Check: shown in the Analyst tab with a share of runs.
7. **Second scenario** from `data/vireon-data` (the Atenos test case) to prove the engine is company-agnostic.
   Check: same UI, new file `src/recon/scenarios/vireon-*.ts`, engine untouched.
8. **Optional narrator:** `narrate(step) → prose` with a cost cap; it may only rewrite text, never numbers or choices (ARCHITECTURE §8).
9. **Remove the legacy code** (`src/engine`, `src/api`, `src/app` except styles, old tests, `functions/api`) once the team accepts the new core.

## 6. Frontend redesign: playable bubble tree (29.11. 10:00, spec `docs/recon-core/PROMPT_BUBBLE_UI.md`)
Done, frontend only (engine untouched): `src/recon/ui/bubbles.tsx` + `bubbles.css` + `ask.ts`, new `App.tsx`.
- Centre: tidy tree of floating bubbles (x = quarter, y = branch), SVG links, active node large and glowing, path vs explored,
  dashed "next" bubbles (Analyst suggestions + All options + Wait a quarter). Hover = what changed / why it matters; click = continue
  from there. Inspector card (bottom left): "Try another decision here" (replays later decisions) and Compare.
- Left: Threats cloud (share + basis, signal, "What if it happens?" stress test). Right: AI analysis cloud (≤ 3 insights, blind-spot label
  per insight) + "What leadership may be missing" (topics grouped Not in records / Assumed fine / Only mentioned / Well discussed;
  bright = touched now) + Ask AI (presets + free text, answers composed from the state in `ask.ts`, no LLM).
- Top: question, company, quarter, decisions, stores, cash, tensions; detailed numbers, actors, tensions, log and sources in the Data drawer.
Next for the UI: keyboard navigation, a mini-map for long trees, Ask AI phrasing variety, optional live LLM behind a cost cap.

## 5. Rules that must stay true (tests enforce most)
Deterministic (seeded), offline, no scenario names in `src/recon/engine` (grep test), numbers only from `model()`, every share labelled
with its basis, ≤ 3 insights, suggestions only where the model says they help, no forced choice between futures, desktop only.

## How to verify
`npm ci && npm run typecheck && npx vitest run && npm run build` (all green on 29.11. 09:00: 554 tests).
Browser: `npx vite preview` or serve `dist/`, then click the path in §4.3.

## 7. Categories, decision packages, wild cards (PROMPT_CATEGORIES_PACKAGES_THREATS.md), done
- **Categories (UI):** six category bubbles around the active node (`categoryInfo`, `★ N suggested`, dimmed when nothing is possible, main blocker on hover). Click opens that category's options as a cluster; exclusive pairs (`exclusivePairs`, derived from `excludes` and opposite flag values) show "⇄ choose one". Taken decisions hang under their category; past categories stay as small ghosts, the path is orange. Max 9 bubbles around the active node.
- **Threats:** three sections: Likely (≥ `MIN_SHARE`), Possible (rarer; occurrences are now kept with `minor: true`), Wild cards (12 `EventDef`s with `wildcard: true`, 1.5–4 %/quarter, Assumption, `why` + signal, real effects). Stress test works for all. The Analyst shows at most one wild card.
- **Packages:** `decide()`/`step()` accept `string[]` (max `MAX_PACKAGE` = 3). `packagePlan()` checks each decision against the state after the earlier ones (immediate effects count, delayed do not); infeasible ones are skipped with a note. `DecisionDef.load` (stores 2–3, subsidiary 2, others 1) vs `Scenario.capacity.of` (execution capacity / 20); excess load costs capacity/speed and may trigger "Too many initiatives at once". UI: "+" on options, package tray with load meter, "Try together" chips from the Analyst. `executionCapacity` was added to `medoidVars`.
- Tests: R7 (wild cards) and R8 (packages) in `core.test.ts`.

## 7. Cinematic particle UI (29.11. 13:00, spec `docs/recon-core/PROMPT_UI_CINEMATIC.md`, branch `ttaika/cinematic-ui`)
`index.html` now loads `src/recon/cinema/main.tsx`; the bubble UI in `src/recon/ui/` is kept but no longer the entry.
- **Engine → UI contract:** `stageView(sc, tree, nodeId): StageView` (`src/recon/engine/stage.ts`, types in `stageTypes.ts`) groups each step into
  **Decisions** (best 7 feasible options, `weight` → cloud size/density, `realisation` likelihood from 10 seeded one-quarter previews, friction tags),
  **Threats** (negative occurrences, tensions, wild cards, leadership blind spots; stakeholder + friction tags; background **world views** — macro,
  labour, regulatory, operating — from `Scenario.worldViews`, shares over the node's runs, linked to the threats they raise) and **Data**
  (assumptions, stakeholder effects, reasoning chain, headline numbers p10–p90, method, sources). No world-view selector anywhere.
  Generic rules: at least two non-physical options in the top 7 when feasible; `DecisionDef.headlineMove` keeps store openings visible.
- **UI** (`src/recon/cinema/`): `ParticleCloud` (canvas, one shared rAF loop, idle drift + breathing, mouse vibration + 1.15–1.2× expansion,
  fog-in), `Stage`/`Carousel`/`TopCloud` (3D round-table ring, arrows/keys/click to rotate, front click or Enter decides, flight of the chosen cloud
  to the top, siblings become dim flanks), `useGame` + `gameWorker` (decide/stageView off the main thread, localStorage with fingerprint),
  `panels.tsx` (Threats + world views left, AI analysis + local Ask right, Data drawer from the bottom). No numbers on clouds; likelihoods only in Data.
- Verify: `npm run typecheck && npx vitest run && npm run build`; plan + review ledger: `docs/plans/cinematic-ui-plan.md`.
- Next: watch the motion in a headed browser on the demo laptop (high-DPI frame rate unverified); remove `src/recon/cinema/panels-demo.*` and
  `particles/demo.*` dev harnesses when no longer needed; a second scenario would prove the stage layer is company-agnostic.
