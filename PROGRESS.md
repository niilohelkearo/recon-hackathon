STATUS: DONE for PROMPT_NIGHT_FINAL core + demo (branch akseli/night-final). Next steps: docs/recon-core/HANDOFF.md §4

## HANDOFF (last updated: see docs/recon-core/HANDOFF.md)

The binding spec is `PROMPT_NIGHT_FINAL.md`. The product is being rewritten as `src/recon/` (engine + desktop UI).
**Read `docs/recon-core/HANDOFF.md` first** (done / in progress / next step / how to verify), then
`docs/recon-core/ARCHITECTURE.md`. The previous product (PU3, lever engine in `src/engine`, UI in `src/app`)
is frozen legacy: do not extend it. It is recoverable on branch `akseli/sim-continue`.

# Progress

- [x] M0: Scaffold (Vite React TS, functions, vitest, zod, scripts, docs)
- [x] M1: Domain + world + state model
  - [x] M1 part 1: types, zod schemas, config, RNG
  - [x] M1 part 2: world layer, state model, levers, feasibility, calibrator
- [x] M2: Data layer + seed data + JSON Schema export
- [x] M3: Agent team + orchestrator (mock) + `npm run sim`
- [x] M4: API
- [x] M5: UI core (War room per PROMPT_UPDATE_2)
- [x] M6: Compare and report UI (learning summary)
- [x] M7: Polish (README, demo script)
- [x] Evidence import (Part 2)
