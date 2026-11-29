# Finland entry demo

The original repository integrates the engine introduced in Akseli's checkpoint `98fe7f6`, the desktop decision workspace, counterfactual comparison fixes and evidence updates. The old demo can be checked out at `5333004`. See [the baseline audit](../strategy-iteration.md) for reproduced issues and [the current architecture](ARCHITECTURE.md) for model scope.

## Rehearse the board decision

1. From the starting position, inspect the local country manager option and its hiring prerequisite.
2. Register a branch, then hire a Finnish country manager and local sales lead. Inspect the modelled reactions of Nordic management and the Finnish team.
3. Select the branch-registration quarter again. Run the distributed Nordic management alternative and compare the two paths at the same quarter.
4. Explore language coverage and signing authority before committing to workshop trade accounts. Use Evidence to inspect the origins of the constraints. Download a board memo for the selected path.

## Verify the project

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run sim -- fi_branch hire_cm decision_rights`. To rehearse interactively, run `npm run dev` and open the printed address on a desktop browser.

All calculations run locally against the bundled scenario. Public observations anchor parts of the scenario. Staffing preferences, corporate policy, probabilities and estimates depend on scenario assumptions. Each board's history is fictional. An event frequency in the simulator describes its sampled runs. There is no live data ingestion, probability calibration against company outcomes, or shared multi-user simulation session.

## Takeover and parallel finish

Continue from the integrated version in the original repository. The binding requirements are in `PROMPT_NIGHT_FINAL.md`. Type checking, all 554 tests and the production build passed. The desktop layout was inspected in Chrome at 1280 × 900.

- **Browser verification owner** — Serve the production bundle from a subdirectory. Run the rehearsal above, download the selected branch's memo, reload to confirm persistence, then reset and verify no previous branch remains. Record the tested commit and any fixes.
- **Release owner** — In parallel, prepare GitHub Pages for the original repository, publish the production bundle, and check its asset paths and desktop entry using the public URL. Add the verified link to the README.
- **Coordinating agent** — Claim separate paths through AgentChat, compare the delivered experience with the night prompt, resolve any gaps, and run the browser rehearsal again on the live release. Record the live URL, test result and remaining limitations here before closing the iteration.
