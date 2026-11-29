import { expect, it } from "vitest";
import { newTree, decide } from "../engine";
import { thansenFinland as scenario } from "../scenarios/thansen-finland";
import { boardMemo } from "../report";

it("exports the selected history when the board explores competing plans", () => {
  const tree = newTree(scenario);
  const branch = decide(scenario, tree, tree.rootId, "fi_branch");
  const hire = decide(scenario, branch.tree, branch.id, "hire_cm");
  const alternate = decide(scenario, hire.tree, branch.id, "nordic_hub");
  const title = (id: string) => scenario.decisions.find(d => d.id === id)!.title;
  const memo = boardMemo(scenario, alternate.tree, hire.id);
  const plan = memo.split("## Next board decision")[0];
  expect(plan).toContain(title("fi_branch"));
  expect(plan).toContain(title("hire_cm"));
  expect(plan).not.toContain(title("nordic_hub"));
  expect(memo).toContain("Signals to watch");
});
