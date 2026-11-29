// Quick CLI walk-through of the ReCon core: `npx tsx scripts/recon-sim.ts [decision ...]`
import { decide, newTree, quarterLabel } from "../src/recon/engine";
import { thansenFinland as sc } from "../src/recon/scenarios/thansen-finland";

const args = process.argv.slice(2);
const demo = ["fi_branch", "hire_cm", "pilot_stores", "continue", "continue"];
let path = args.length ? args : demo;
if (args[0] === "--rounds") {
  const count = Number(args[1]);
  if (args.length !== 2 || !Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error("Use --rounds with an integer from 1 to 100.");
  }
  path = Array.from({ length: count }, (_, index) => demo[index] ?? "continue");
}
console.log("Hypothetical Finland entry. Percentages below are simulated frequencies.");
let tree = newTree(sc, "demo");
let id = tree.rootId;
for (const d of path) {
  ({ tree, id } = decide(sc, tree, id, d === "continue" ? null : d));
  const n = tree.nodes[id];
  const v = n.state.v;
  console.log(`\n== ${quarterLabel(sc, n.state.quarter)} ${d}: ${n.result!.headline}`);
  console.log(`   stores ${v.stores} rev ${v.revenueQ.toFixed(2)} gm ${v.grossMarginPct.toFixed(1)} ebit ${v.ebitQ.toFixed(2)} cash ${v.cumCash.toFixed(1)} | align ${v.alignment.toFixed(0)} speed ${v.decisionSpeed.toFixed(0)} trust ${v.customerTrust.toFixed(0)} insight ${v.marketInsight.toFixed(0)} exec ${v.executionCapacity.toFixed(0)} | nordic ${v.nordicControl.toFixed(0)} fiAut ${v.fiAutonomy.toFixed(0)} se ${v.swedenProgress.toFixed(0)} dc ${v.dcLoad.toFixed(0)}`);
  console.log(`   flags ${n.state.flags.join(",")} tensions ${n.state.tensions.map((t) => `${t.a}>${t.b}:${t.severity.toFixed(2)}`).join(" ")}`);
  for (const o of n.result!.occurrences.slice(0, 8)) console.log(`   ${o.inSettled ? "*" : " "} ${(o.share * 100).toFixed(0).padStart(3)}% ${o.kind.padEnd(8)} ${o.title}  cash ${o.impactCash.toFixed(2)} caps ${o.impactCaps.toFixed(1)}`);
  for (const f of n.result!.findings) console.log(`   ! [${f.type}] ${f.headline} (score ${f.score.toFixed(3)}, cov ${f.coverage})\n       ${f.records}`);
  console.log(`   suggested: ${n.result!.options.filter((o) => o.suggested).map((o) => o.id).join(", ")}`);
}
