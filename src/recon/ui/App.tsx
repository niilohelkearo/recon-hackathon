// ReCon desktop app (PROMPT_NIGHT_FINAL): decision tree | situation | analyst + next decision.
// The whole engine runs in the browser (deterministic, no API calls).
import { useEffect, useMemo, useRef, useState } from "react";
import { changeDecision, decide, newTree, optionsAt, pathTo, quarterLabel, stressTest, type Tree } from "../engine";
import { thansenFinland as sc } from "../scenarios/thansen-finland";
import { AnalystPanel, ComparePanel, DecisionPanel, Situation, TreePanel } from "./panels";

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

/** The leaf below `id` on the path the user was exploring (or the first-child chain). */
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
  const [changing, setChanging] = useState<string | null>(null);
  const [replay, setReplay] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string[]>([]);
  const [showCmp, setShowCmp] = useState(false);

  useEffect(() => save(tree), [tree]);
  const side = useRef<HTMLElement>(null);
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => {
    side.current?.scrollTo({ top: 0 });
    main.current?.querySelector(".rc-sit")?.scrollTo({ top: 0 });
  }, [selected, changing]);
  const node = tree.nodes[selected] ?? tree.nodes[tree.rootId];
  const changingNode = changing ? tree.nodes[changing] : null;
  const baseForDecision = changingNode?.parentId ? tree.nodes[changingNode.parentId] : node;
  const options = useMemo(() => optionsAt(sc, tree, baseForDecision.id), [tree, baseForDecision.id]);
  const laterTitles = useMemo(() => {
    if (!changingNode) return [];
    const leaf = leafBelow(tree, changingNode.id, lastLeaf);
    const p = pathTo(tree, leaf);
    const i = p.findIndex((n) => n.id === changingNode.id);
    return p.slice(i + 1).filter((n) => n.kind !== "stress").map((n) => (n.decisionId ? sc.decisions.find((d) => d.id === n.decisionId)!.title : "Continue"));
  }, [tree, changingNode, lastLeaf]);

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
        setChanging(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    }, 20);
  }

  const onDecide = (id: string | null) =>
    run(() => (changingNode ? changeDecision(sc, tree, changingNode.id, id, leafBelow(tree, changingNode.id, lastLeaf), replay) : decide(sc, tree, node.id, id)));
  const onStress = (key: string) => run(() => stressTest(sc, tree, node.id, key));
  const select = (id: string) => {
    setSelected(id);
    setPreview(null);
    setChanging(null);
    if (!pathTo(tree, lastLeaf).some((n) => n.id === id)) setLastLeaf(id);
  };
  const toggleCmp = (id: string) => setCmp((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c.slice(-1), id]));
  const reset = () => {
    const t = newTree(sc, "demo");
    setTree(t);
    setSelected(t.rootId);
    setLastLeaf(t.rootId);
    setPreview(null);
    setChanging(null);
    setCmp([]);
  };

  return (
    <div className="rc-app">
      <header className="rc-top">
        <span className="rc-brand">ReCon</span>
        <span className="rc-sep" />
        <span className="rc-q-top">{sc.question}</span>
        <span className="rc-grow" />
        <span className="rc-mono rc-small">{quarterLabel(sc, node.state.quarter)}</span>
        {cmp.length === 2 && <button className="rc-btn small" onClick={() => setShowCmp(true)}>Compare A ↔ B</button>}
        <button className="rc-link" onClick={reset}>New game</button>
      </header>
      <div className="rc-notice">{sc.notice}</div>
      <div className="rc-body" ref={main}>
        <TreePanel sc={sc} tree={tree} selected={node.id} onSelect={select} onChange={(id) => { setSelected(id); setChanging(id); setPreview(null); }} compareSel={cmp} onToggleCompare={toggleCmp} />
        <Situation sc={sc} tree={tree} node={node} />
        <aside className="rc-col rc-side" ref={side}>
          {error && <p className="rc-blocked">{error}</p>}
          <AnalystPanel sc={sc} node={node} onPreview={(id) => { setPreview(id); }} onStress={onStress} />
          <DecisionPanel
            sc={sc}
            node={baseForDecision}
            options={options}
            preview={preview}
            setPreview={setPreview}
            onDecide={onDecide}
            changing={changingNode}
            replay={replay}
            setReplay={setReplay}
            laterTitles={laterTitles}
            onCancelChange={() => setChanging(null)}
            busy={busy}
          />
        </aside>
      </div>
      {showCmp && cmp.length === 2 && <ComparePanel sc={sc} tree={tree} a={cmp[0]} b={cmp[1]} onClose={() => setShowCmp(false)} />}
    </div>
  );
}
