// TEMPORARY harness for Task 4 (side panels + Data drawer). Not part of the product bundle.
// Dev server: /src/recon/cinema/panels-demo.html?step=1&drawer=1&expand=1&ask=What+is+the+biggest+risk%3F&next=1&empty=1
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter-tight/latin-400.css";
import "@fontsource/inter-tight/latin-500.css";
import "@fontsource/inter-tight/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import { decide, newTree, stageView } from "../engine";
import type { StageView } from "../engine/stageTypes";
import { thansenFinland as sc } from "../scenarios/thansen-finland";
import { mockStage } from "./mockStage";
import { AnalysisPanel, DataDrawer, ThreatsPanel } from "./panels";

const q = new URLSearchParams(location.search);
const OFFERED = [
  { id: "fi_branch", title: "Register a Finnish branch (sivuliike)" },
  { id: "hire_cm", title: "Hire Finnish country manager" },
  { id: "fi_service", title: "Build Finnish-language customer service" },
];

// ?real=1: the engine's own stageView (whatever Task 1 has landed) instead of the mock, deciding the first option each step.
function realStage(step: number): StageView {
  let tree = newTree(sc, "demo");
  let nodeId = tree.rootId;
  for (let i = 0; i < step; i++) {
    const first = stageView(sc, tree, nodeId).decisions[0];
    if (!first) break;
    const r = decide(sc, tree, nodeId, first.id);
    tree = r.tree;
    nodeId = r.id;
  }
  return stageView(sc, tree, nodeId);
}

function stage(step: number): StageView {
  if (q.get("real") === "1") return realStage(step);
  const v = mockStage(step, step === 0 ? null : OFFERED[(step - 1) % OFFERED.length], OFFERED);
  if (q.get("empty") !== "1") return v;
  return {
    ...v,
    blocked: [],
    decisions: [],
    threats: { items: [], worldViews: [] },
    analysis: { headline: v.analysis.headline, notPossibleYet: [], keepInMind: [] },
    data: { assumptions: [], stakeholderEffects: [], reasoning: [], numbers: [], method: "", sources: [] },
  };
}

function typeInto(el: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function Demo() {
  const [step, setStep] = useState(Number(q.get("step") ?? 1));
  const [drawer, setDrawer] = useState(q.get("drawer") === "1");
  const view = useMemo(() => stage(step), [step]);

  useEffect(() => {
    const timers: number[] = [];
    if (q.get("next") === "1") timers.push(window.setTimeout(() => setStep((s) => s + 1), Number(q.get("at") ?? 1200)));
    if (q.get("expand")) timers.push(window.setTimeout(() => document.querySelectorAll<HTMLButtonElement>(".cx-threat-head")[Number(q.get("expand")) - 1]?.click(), 900));
    const asks = q.getAll("ask");
    asks.forEach((a, i) =>
      timers.push(
        window.setTimeout(() => {
          const el = document.querySelector<HTMLTextAreaElement>(".cx-ask-input");
          if (!el) return;
          typeInto(el, a);
          if (q.get("type") !== "1") el.form?.requestSubmit();
        }, 900 + i * 700),
      ),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  return (
    <div style={{ ["--cx-panel-w" as string]: "clamp(280px, 21vw, 340px)", display: "grid", gridTemplateColumns: "var(--cx-panel-w) 1fr var(--cx-panel-w)", height: "100vh", background: "#000" }}>
      <ThreatsPanel view={view} />
      <main style={{ position: "relative", display: "grid", placeItems: "center", color: "rgba(255,255,255,0.3)", font: '400 13px "Inter Tight", sans-serif' }}>
        <div style={{ textAlign: "center" }}>
          <p>centre stage (Task 3) · step {step}</p>
          <button onClick={() => setStep((s) => s + 1)}>next step</button> <button onClick={() => setStep((s) => Math.max(0, s - 1))}>previous</button>
        </div>
        <button onClick={() => setDrawer((d) => !d)} style={{ position: "absolute", right: 24, bottom: 20, background: "none", border: 0, color: "#fff", font: "inherit", cursor: "pointer" }}>
          Data
        </button>
      </main>
      <AnalysisPanel view={view} />
      <DataDrawer view={view} open={drawer} onClose={() => setDrawer(false)} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
