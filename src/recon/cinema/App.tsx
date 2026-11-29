// CONTRACT STUB — Task 3 replaces this with the cinematic stage (PROMPT_UI_CINEMATIC §2, §5A, §5B, §5E).
import { useMemo, useState } from "react";
import { decide, newTree, stageView, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";
import { ParticleCloud } from "./ParticleCloud";
import { AnalysisPanel, DataDrawer, ThreatsPanel } from "./panels";

export function App() {
  const [tree, setTree] = useState<Tree>(() => newTree(sc, "demo"));
  const [nodeId, setNodeId] = useState(tree.rootId);
  const [data, setData] = useState(false);
  const view = useMemo(() => stageView(sc, tree, nodeId), [tree, nodeId]);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "320px 1fr 320px", height: "100vh", background: "#000", color: "#fff" }}>
      <ThreatsPanel view={view} />
      <main>
        <ParticleCloud width={420} height={160} density={1}>{view.current?.title ?? view.question}</ParticleCloud>
        {view.decisions.map((d) => (
          <ParticleCloud key={d.id} width={160 + d.weight * 120} height={100 + d.weight * 60} density={d.weight} onClick={() => { const r = decide(sc, tree, nodeId, d.id); setTree(r.tree); setNodeId(r.id); }}>{d.title}</ParticleCloud>
        ))}
        <button onClick={() => setData(true)}>Data</button>
      </main>
      <AnalysisPanel view={view} />
      <DataDrawer view={view} open={data} onClose={() => setData(false)} />
    </div>
  );
}
