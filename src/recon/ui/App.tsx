// ReCon desktop app: playable bubble tree in the centre, Threats cloud left, AI analysis + Ask AI right.
// The engine runs in the browser (deterministic, no API calls). Detailed data lives in a drawer.
import { useEffect, useMemo, useState } from "react";
import { changeDecision, decide, MAX_PACKAGE, newTree, packagePlan, optionsAt, pathTo, stressTest, type Category, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";
import { AnalysisCloud, AskAI, BubbleTree, DecisionPopup, OptionsPopup, OwnDecisionPopup, PackageTray, ThreatsCloud } from "./bubbles";
import { ComparePanel, DataSources, Situation } from "./panels";

const KEY = "recon.night-final.tree.v2";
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
  const [showOwn, setShowOwn] = useState(false);
  const [openCat, setOpenCat] = useState<Category | null>(null);
  const [pkg, setPkg] = useState<string[]>([]);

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
        setPkg([]);
        setOpenCat(null);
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
    if (id !== selected) { setPkg([]); setOpenCat(null); }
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
  const canAdd = (id: string) => !pkg.includes(id) && pkg.length < MAX_PACKAGE && packagePlan(sc, node.state, [...pkg, id]).ok.includes(id);
  const toggleAdd = (id: string) => setPkg((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_PACKAGE ? p : [...p, id]));
  const reset = () => {
    const t = newTree(sc, "demo");
    setTree(t);
    setSelected(t.rootId);
    setLastLeaf(t.rootId);
    setPreview(null);
    setChanging(null);
    setCmp([]);
    setPkg([]);
    setOpenCat(null);
  };

  return (
    <div className="bx-app">
      <header className="bx-top">
        <span className="rc-brand">ReCon</span>
        <span className="rc-grow" />
        {node.parentId && <button className={`rc-link ${cmp.includes(node.id) ? "on" : ""}`} onClick={() => toggleCmp(node.id)}>{cmp.includes(node.id) ? "Pick another bubble to compare" : "Compare"}</button>}
        <button className="rc-btn ghost small" onClick={() => setShowData(true)}>Data</button>
        <button className="rc-link" onClick={reset}>New game</button>
      </header>
      <div className="bx-body">
        <ThreatsCloud sc={sc} node={node} onStress={(k) => run(() => stressTest(sc, tree, node.id, k))} />
        <main className="bx-center">
          {error && <p className="rc-blocked bx-error">{error}</p>}
          <BubbleTree sc={sc} tree={tree} active={node.id} openCat={openCat} onOpenCat={(nid, c) => { select(nid); setOpenCat(c); }} onSelect={select} onPreview={(id) => { setChanging(null); setPreview(id); }} pkg={pkg} onAdd={toggleAdd} canAdd={canAdd} onMore={(nid) => { select(nid); setShowOptions(true); }} onOwn={(nid) => { select(nid); setShowOwn(true); }} onContinue={(nid) => run(() => decide(sc, tree, nid, null))} compareSel={cmp} busy={busy} />
          <PackageTray sc={sc} node={node} pkg={pkg} busy={busy} onRemove={toggleAdd} onClear={() => setPkg([])} onPlay={() => run(() => decide(sc, tree, node.id, pkg.length === 1 ? pkg[0] : pkg))} />
        </main>
        <aside className="bx-right">
          <AnalysisCloud sc={sc} node={node} onPreview={(id) => { setChanging(null); setPreview(id); }} onPackage={(ids) => setPkg(ids.slice(0, MAX_PACKAGE))} />
          <AskAI sc={sc} node={node} />
        </aside>
      </div>
      <div className="rc-notice">{sc.notice}</div>

      {showOptions && !preview && (
        <OptionsPopup
          options={options}
          title={changingNode ? `Try another decision instead of “${changingNode.decisionId ? sc.decisions.find((d) => d.id === changingNode.decisionId)?.title : "continuing"}” — later decisions are replayed` : "All options"}
          onPick={setPreview}
          pkg={changingNode ? undefined : pkg}
          onAdd={changingNode ? undefined : toggleAdd}
          canAdd={canAdd}
          onClose={() => { setShowOptions(false); setChanging(null); }}
        />
      )}
      {showOwn && !preview && <OwnDecisionPopup sc={sc} options={options} onPick={(id) => { setShowOwn(false); setPreview(id); }} onClose={() => setShowOwn(false)} />}
      {preview && <DecisionPopup sc={sc} node={base} id={preview} busy={busy} changing={Boolean(changingNode)} pkg={pkg} canAdd={canAdd} onAdd={(id) => { toggleAdd(id); setPreview(null); }} onDecide={onDecide} onClose={() => setPreview(null)} />}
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
