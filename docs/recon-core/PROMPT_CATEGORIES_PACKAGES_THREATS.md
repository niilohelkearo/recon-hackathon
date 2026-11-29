# SYSTEM PROMPT — ReCon: Categories, Decision Packages and Wider Threats

## 0. Context

You are continuing ReCon, a strategic decision simulation for leadership teams (branch `akseli/night-final`,
repo `niilohelkearo/recon-hackathon`). Read first: `docs/recon-core/HANDOFF.md`, `docs/recon-core/ARCHITECTURE.md`,
`docs/recon-core/PROMPT_BUBBLE_UI.md`.

The product works: a company-agnostic engine (`src/recon/engine/`), one scenario (`src/recon/scenarios/thansen-finland.ts`,
Thansen entering Finland) and a desktop bubble UI (`src/recon/ui/`): a playable tree in the centre, a Threats cloud on the left,
an AI analysis cloud with Ask AI on the right. Every decision is simulated in 160 seeded runs; the most representative run
becomes the next state. Actors react from their own incentives; internal tensions are detected; legal and organisational
prerequisites gate decisions; the Analyst ranks findings by what the leadership records do not already cover.

Three problems remain, found by the team while playing the demo:

1. **Too many options at once.** Every step offers about 20 decisions. They are hard to scan and are not organised.
2. **One decision per step is unrealistic.** Many decisions are not mutually exclusive; leadership often takes two or three
   together in the same quarter (e.g. register a branch + hire a country manager + build Finnish service).
3. **Too few threats.** The Threats cloud shows only a few risks, and nothing unlikely but serious ("far-fetched" scenarios).

This iteration fixes these three, in this order. Keep everything else as it is.

## 1. Rules that stay in force

- Do not rewrite the engine or the state model. Extend them minimally and keep them company-agnostic: no scenario names in
  `src/recon/engine/` (a grep test enforces it).
- Deterministic and offline: seeded RNG, no LLM calls, no API credits.
- Every likelihood shown carries its basis label (Model / Empirical / Assumption). Never present a share of runs as a forecast.
- Desktop only. Lightweight React + CSS + SVG; no new heavy dependencies.
- Keep the repo green after each part: `npm run typecheck && npx vitest run && npm run build`.
- After each part: check the click path in a browser, push to the branch, update `docs/recon-core/HANDOFF.md`.

## 2. Part A — Categorised decisions (frontend only, do first)

Goal: a non-technical user sees at a glance what kinds of moves exist and where to start.

- Around the active node, replace the individual option bubbles with **six category bubbles**: Physical, People & HR,
  Language & culture, Legal & contracts, Governance, Commercial (the existing `Category` values and `CATEGORY` labels).
- Each category bubble shows how many options are available now and, if any, a mark such as "★ 2 suggested"
  (from `OptionView.suggested`). Categories with no feasible option are dimmed but still visible, with the main blocker on hover
  (e.g. "needs a Finnish legal entity").
- Clicking a category opens its options as a small cluster of sub-bubbles next to it (one level only). Clicking an option opens
  the existing decision preview popup.
- **Mutually exclusive options** are shown as a pair with a small "choose one" marker. Derive them from the data, not from a
  hard-coded list: two decisions are exclusive if one `excludes` a flag the other sets (e.g. branch vs subsidiary,
  exclusive tyre partner vs own tyre service), or if they set opposite values of the same flag (Finnish service vs Nordic
  shared service).
- Keep the "Write your own…", "All options…" and "Wait and see" bubbles.
- Keep the ghost behaviour: at a past step, every category bubble that was offered stays visible as a small ghost; the chosen
  option's path is orange.

Acceptance: at any step the active node has at most 9 bubbles around it (6 categories + 3 utility bubbles); the Analyst's
suggestions are visible on the category bubbles; exclusive pairs are marked; existing tests pass.

## 3. Part B — Wider threats, including wild cards

Goal: leadership sees likely risks, unlikely ones and far-fetched but serious ones, each clearly labelled.

- Split the Threats cloud into three sections:
  1. **Likely** — occurrences in at least 8 % of runs (today's list).
  2. **Possible** — occurrences below 8 % that today are filtered out. Keep them in `StepResult.occurrences` with a flag
     instead of dropping them (lower `MIN_SHARE` for collection, filter in the UI).
  3. **Wild cards** — rare, high-impact events, always labelled *Assumption*, with a one-line "why it could happen" and a
     signal to watch.
- Add 10–12 wild-card events to the scenario as normal `EventDef`s (rate 1–4 % per quarter, `basis: "assumption"`,
  `topics`, `signal`, real `effects` on variables, so they change the simulation when they happen). Suggested set:
  Motonet acquired by a foreign retailer; a key supplier goes bankrupt; loyalty-data breach; competition authority (KKV)
  investigates price campaigns; logistics strike in Sweden; EU tariffs on imported parts; an exceptionally mild winter;
  cyber attack on the webshop; the Swedish rollout runs into a crisis and absorbs the group's cash; a key person leaves the
  Danish HQ; a large fleet customer goes to a competitor; a landlord refuses lease renewal. Add a `wildcard: true` field to
  `EventDef` so the UI can separate them; the engine stays generic.
- Wild cards also go through the Analyst: one that touches a topic the records never discuss is ranked higher, exactly like
  other findings. At most one wild card may appear among the three Analyst insights.
- "What if it happens?" (stress test) works for every section.

Acceptance: the Threats cloud always shows the three sections; wild cards are labelled Assumption with their rate; a test
shows that a wild card's effects change the state when forced; the Analyst never shows more than one wild card.

## 4. Part C — Decision packages (small engine change, do last)

Goal: leadership can take 1–3 decisions in the same quarter, and the cost of doing too much at once is visible.

- **UI:** each option in the category clusters and in "All options" gets an "Add to package" control. A package tray
  (bottom of the centre area) lists the chosen decisions in order, with a "Play the quarter" button. Single-decision play
  still works with one click as today.
- **Feasibility in order:** a package is applied in the order chosen; each decision is checked against the state after the
  previous ones in the same quarter (so "branch → country manager" works in one quarter). Immediate effects of earlier
  decisions count; delayed effects do not (a subsidiary still takes a quarter).
- **Execution load:** each decision has a `load` (default 1; large physical moves 2). A package above the organisation's
  available execution capacity shows a warning before playing and, when played, reduces `executionCapacity` and raises the
  chance of execution problems (e.g. a new event "Too many initiatives at once: projects slip"). Taking more decisions is
  allowed but never free.
- **Engine:** `step()` and `decide()` accept `decisionIds: string[]` (a single id stays supported). Tensions are detected for
  the package as a whole and for each decision. The tree node stores the list; its bubble shows the package (e.g.
  "Branch + Country manager + Finnish service"). Replay ("try another decision here") and compare keep working.
- **Analyst:** suggestions may propose a package when two decisions address the same finding together
  (e.g. country manager + decision rights).

Acceptance: a package of three feasible decisions plays in one quarter and produces one tree node; an infeasible decision
inside a package is reported and skipped with a note; an overloaded package lowers execution capacity in the settled state;
new vitest tests cover these; all existing tests pass.

## 5. Documentation

Update `docs/recon-core/HANDOFF.md` (new section), `ARCHITECTURE.md` (packages, wild cards, category view) and `DECISIONS.md`
(choices made, e.g. load values, wild-card rates). Keep the demo link in `DEMO.md` current.

## 6. Final instruction

Keep it simple. The user should feel: "I can see what kinds of moves I have, I can combine them, and I can see what could go
wrong — even the unlikely things." Do not add features beyond these three.
