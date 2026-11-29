# ReCon strategy iteration

## Baseline checked on 29 November 2026

| Snapshot | Verification | Implication |
| --- | --- | --- |
| Original main at `261bf48` | The default UI client instantiates `createFakeApi()`. Round and report routes in the server have unfinished handlers. The advertised `scripts/sim.ts` entry point is absent. | Preserve the country, company and industry packs, economic model, and repo coordination. Main alone does not provide a working end-to-end reference for later decisions. |
| Akseli's demo at `5333004` (PR #8) | From an exported clean tree, install, typecheck, production build, 537 tests, two CLI rounds and the leadership learning rehearsal passed. Tested the production build in desktop Chrome on a static server. Selecting the board draft showed three hypothetical futures. The user had to enter a future to reach the next decision. | Use as a behavioural reference for branching, source attribution and the browser fallback. Retaining its default interaction would preserve the problem the board wants to solve. |
| World-settling branch at `07d2534` | Its diff from the shared ancestor contains a prompt document only. This branch has a different version of `PROMPT_UPDATE_3.md` from PR #8. | Its proposal distinguishes pending events from settled decisions. A prompt file alone does not verify the runtime behaviour. Recheck the handoff commit before choosing a final base. |

### Reproduced decision errors at 5333004

Using the bundled Thansen/Finland context and seed 42, the default decision parser produced these actions. The quoted inputs can be reused as regression cases.

| Input | Executed actions |
| --- | --- |
| “Hire a country manager” | Hires country management **and** three extra support staff. Both keyword rules fire on a single hire. The manager handler reduces head-office load and adds a recurring cost. It has no expression of delegated authority or local hiring power. |
| “Provide Finnish-language customer support” | Keeps the current plan. Language coverage and customer access do not change. |
| “Establish a local subsidiary” | Keeps the current plan. The model creates neither an entity nor new contractual options. |

The feasibility checker reports regulatory issues as warnings and the round proceeds. The Analyst currently ranks futures using predefined themes. The fictional board minutes are explicitly labelled and include a useful tension between Finland and the Swedish rollout.

### A fresh exploration retains decisions from the discarded session

In desktop Chrome, run the board draft, choose **New exploration → Discard**, replace the strategic question, and begin again. The new tree already contains the previous board decision and all three of its futures. The game resets, but the exploration view reloads a separate round cache from browser storage keyed by node and move. A clean board discussion should begin at its own root. Regression case: reloading preserves a session, discarding clears its paths, and returning to a parent within the same session preserves sibling paths.

## Acceptance cases for the new iteration

- Start at the same board decision. Give a Finland lead authority in one branch and retain Nordic authority in another. Observe who can act next, which team carries the load, and whether a stakeholder changes behaviour. Keep both paths available when revisiting the parent.
- Change language coverage with the footprint held constant. Inspect how customer or partner behaviour changes this round and what becomes possible next round.
- Try a contract with an unmet prerequisite. Show exactly which requirement blocks it, where the requirement comes from, and which feasible action can satisfy it. Distinguish a hypothetical customer or partner condition from Finnish law.
- Hold the world and decision fixed while varying the documentary record. The Analyst may change the priority of its findings. The simulation of the world must remain unchanged. Missing records indicate uncertainty about coverage.
- Complete consecutive decisions, revisit a parent and compare alternatives on a desktop with no live model calls. Verify the same engine transition through user-facing and programmatic entry points. Attribute observed facts, fictional internal records and model-derived judgements separately.

This checkpoint contains the baseline audit. Product implementation begins when the other agent hands over its current work.
