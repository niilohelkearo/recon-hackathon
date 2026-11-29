// ReCon desktop app: playable bubble tree in the centre, Threats cloud left, AI analysis + Ask AI right.
// The engine runs in the browser (deterministic, no API calls). Detailed data lives in a drawer.
import { useEffect, useMemo, useState } from "react";
import { changeDecision, decide, newTree, optionsAt, pathTo, quarterLabel, stressTest, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";
import { AnalysisCloud, AskAI, BubbleTree, DecisionPopup, Inspector, OptionsPopup, ThreatsCloud } from "./bubbles";
import { ComparePanel, DataSources, fmt, Situation } from "./panels";

const KEY = "recon.night-final.tree.v1";
function load(): Tree | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as Tree | null;
    return t && t.scenarioId === sc.id && t.nodes[t.rootId] ? t : null;
  } catch {
    return null;
  }
}
function save(t: Tree) {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* storage unavailable: keep in memory */
  }
}

/** The leaf below `id` on the path the user was exploring (or the newest child chain). */
function leafBelow(tree: Tree, id: string, lastLeaf: string): string {
  if (pathTo(tree, lastLeaf).some((n) => n.id === id)) return lastLeaf;
  let n = tree.nodes[id];
  while (n.children.length) n = tree.nodes[n.children[n.children.length - 1]];
  return n.id;
}

export function App() {
  const [tree, setTree] = useState<Tree>(() => load() ?? newTree(sc, "demo"));
  const [selected, setSelected] = useState<string>(() => tree.rootId);
  const [lastLeaf, setLastLeaf] = useState<string>(() => tree.rootId);
  const [preview, setPreview] = useState<string | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [changing, setChanging] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string[]>([]);
  const [showCmp, setShowCmp] = useState(false);
  const [showData, setShowData] = useState(false);

  useEffect(() => save(tree), [tree]);
  const node = tree.nodes[selected] ?? tree.nodes[tree.rootId];
  const changingNode = changing ? tree.nodes[changing] : null;
  const base = changingNode?.parentId ? tree.nodes[changingNode.parentId] : node;
  const options = useMemo(() => optionsAt(sc, tree, base.id), [tree, base.id]);

  function run(fn: () => { tree: Tree; id: string }) {
    setBusy(true);
    setError(null);
    setTimeout(() => {
      try {
        const r = fn();
        setTree(r.tree);
        setSelected(r.id);
        setLastLeaf(r.id);
        setPreview(null);
        setShowOptions(false);
        setChanging(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    }, 20);
  }
  const onDecide = (id: string | null) =>
    run(() => (changingNode ? changeDecision(sc, tree, changingNode.id, id, leafBelow(tree, changingNode.id, lastLeaf), true) : decide(sc, tree, node.id, id)));
  const select = (id: string) => {
    setSelected(id);
    setPreview(null);
    setChanging(null);
    if (!pathTo(tree, lastLeaf).some((n) => n.id === id)) setLastLeaf(id);
  };
  const toggleCmp = (id: string) => {
    const next = cmp.includes(id) ? cmp.filter((x) => x !== id) : [...cmp.slice(-1), id];
    setCmp(next);
    if (next.length === 2) setShowCmp(true);
  };
  const reset = () => {
    const t = newTree(sc, "demo");
    setTree(t);
    setSelected(t.rootId);
    setLastLeaf(t.rootId);
    setPreview(null);
    setChanging(null);
    setCmp([]);
  };
  const v = node.state.v;
  const vd = (id: string) => sc.vars.find((x) => x.id === id);

  return (
    <div className="bx-app">
      <header className="bx-top">
        <span className="rc-brand">ReCon</span>
        <div className="bx-question">
          <span className="rc-muted rc-small">{sc.company} · strategic question</span>
          <b>{sc.question}</b>
        </div>
        <div className="bx-status">
          <span><em>{quarterLabel(sc, node.state.quarter)}</em>now</span>
          <span><em>{node.state.decided.length}</em>decisions</span>
          <span><em>{fmt(vd("stores"), v.stores ?? 0)}</em>stores</span>
          <span><em>{fmt(vd("cumCash"), v.cumCash ?? 0)}</em>cash so far</span>
          <span className={node.state.tensions.length ? "warn" : ""}><em>{node.state.tensions.length}</em>internal tensions</span>
        </div>
        <button className="rc-btn ghost small" onClick={() => setShowData(true)}>Data</button>
        <button className="rc-link" onClick={reset}>New game</button>
      </header>
      <div className="bx-body">
        <ThreatsCloud node={node} onStress={(k) => run(() => stressTest(sc, tree, node.id, k))} />
        <main className="bx-center">
          <Inspector sc={sc} node={node} onChange={() => { setChanging(node.id); setShowOptions(true); }} onCompare={() => toggleCmp(node.id)} cmpOn={cmp.includes(node.id)} />
          {error && <p className="rc-blocked bx-error">{error}</p>}
          <BubbleTree sc={sc} tree={tree} active={node.id} onSelect={select} onPreview={(id) => { setChanging(null); setPreview(id); }} onMore={() => { setChanging(null); setShowOptions(true); }} onContinue={() => onDecide(null)} compareSel={cmp} busy={busy} />
          <div className="bx-legend">
            <span><i className="lg active" />you are here</span>
            <span><i className="lg path" />path so far</span>
            <span><i className="lg explored" />explored elsewhere</span>
            <span><i className="lg next" />possible next decisions</span>
          </div>
        </main>
        <aside className="bx-right">
          <AnalysisCloud sc={sc} node={node} onPreview={(id) => { setChanging(null); setPreview(id); }} />
          <AskAI sc={sc} node={node} />
        </aside>
      </div>
      <div className="rc-notice">{sc.notice}</div>

      {showOptions && !preview && (
        <OptionsPopup
          options={options}
          title={changingNode ? `Try another decision instead of “${changingNode.decisionId ? sc.decisions.find((d) => d.id === changingNode.decisionId)?.title : "continuing"}” — later decisions are replayed` : `All options for ${quarterLabel(sc, node.state.quarter + 1)}`}
          onPick={setPreview}
          onClose={() => { setShowOptions(false); setChanging(null); }}
        />
      )}
      {preview && <DecisionPopup sc={sc} node={base} id={preview} busy={busy} changing={Boolean(changingNode)} onDecide={onDecide} onClose={() => setPreview(null)} />}
      {showCmp && cmp.length === 2 && <ComparePanel sc={sc} tree={tree} a={cmp[0]} b={cmp[1]} onClose={() => { setShowCmp(false); setCmp([]); }} />}
      {showData && (
        <div className="pop-back" onClick={() => setShowData(false)}>
          <div className="bx-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="rc-insight-top"><b>Data behind this situation</b><button className="rc-link" onClick={() => setShowData(false)}>Close</button></div>
            <Situation sc={sc} tree={tree} node={node} />
            <div className="rc-card"><div className="rc-card-h">Sources</div><DataSources sc={sc} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
