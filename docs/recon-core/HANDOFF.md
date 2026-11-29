# HANDOFF — PROMPT_NIGHT_FINAL (branch `akseli/night-final`)

Last updated: 29.11.2026 03:35 (Claude, session 1). Status: **framework written, engine in progress.**

## Done
- Spec copied verbatim: `PROMPT_NIGHT_FINAL.md`.
- Audit of the previous demo + choice of starting point: `docs/recon-core/AUDIT.md`.
- Binding architecture, milestones R1–R8 and acceptance tests: `docs/recon-core/ARCHITECTURE.md`.

## In progress
- R1–R3: engine in `src/recon/engine/` (not pushed yet).

## Next step
Implement R1 → R8 in order (ARCHITECTURE §7). Keep the repo green after every milestone.

## How to verify
`npm ci && npm run typecheck && npx vitest run src/recon && npm run build`
