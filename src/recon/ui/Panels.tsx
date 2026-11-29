import { useState } from "react";
import { compare, quarterLabel, type Tree, type TreeNode } from "../engine";
import { basisNames, formatValue, scenario, titleOf } from "./study";

export function Evidence() {
  return <section className="sheet"><h2>Evidence and assumptions</h2>
    {(["public_fact", "model_assumption"] as const).map(kind => <section key={kind}><h3>{kind === "public_fact" ? "Public evidence" : "Model assumptions"}</h3>
      <dl className="ledger">{scenario.evidence.filter(f => f.kind === kind).map(f => <div key={f.id}><dt>{f.source ? <a href={f.source} target="_blank" rel="noreferrer">{f.label} ↗</a> : f.label}</dt><dd>{f.value} {f.asOf && <small>{f.asOf}</small>}</dd></div>)}</dl></section>)}
    <h3>Synthetic leadership records</h3><p>These fictional records represent the material available to the Analyst. A missing topic leaves leadership’s knowledge uncertain.</p>
    {scenario.records.map(r => <details key={r.id}><summary>{r.title}</summary><ul>{r.topics.map(t => <li key={t.topic}>{t.note}</li>)}</ul></details>)}</section>;
}

export function Comparison({tree, active}: {tree: Tree; active: TreeNode}) {
  const others = Object.values(tree.nodes).filter(n => n.id !== active.id);
  const [otherId, setOtherId] = useState(others.find(n => n.state.quarter === active.state.quarter)?.id ?? active.parentId ?? others[0]?.id);
  const other = tree.nodes[otherId];
  if (!other) return <section className="sheet"><h2>Compare paths</h2><p>Run a decision to compare the result with the starting position.</p></section>;
  const c = compare(scenario, tree, active.id, other.id);
  return <section className="sheet"><h2>Compare paths</h2>
    <div className="pair"><div><small>Selected position</small><b>{titleOf(active)}</b>{quarterLabel(scenario,active.state.quarter)}</div>
      <label>Compare with<select value={other.id} onChange={e => setOtherId(e.target.value)}>{others.map(n => <option value={n.id} key={n.id}>{quarterLabel(scenario,n.state.quarter)} · {titleOf(n)}</option>)}</select></label></div>
    <p>Values are model estimates at the selected quarters.</p>
    <table><thead><tr><th>Measure</th><th>Selected</th><th>Comparison</th></tr></thead><tbody>{c.rows.map(v => <tr key={v.id}><td>{v.label}</td><td>{formatValue(v.a,v.digits,v.unit)}</td><td>{formatValue(v.b,v.digits,v.unit)}</td></tr>)}</tbody></table>
    <h3>Internal tensions unique to each position</h3><p>Selected · {c.tensions.onlyA.join(", ") || "None"}</p><p>Comparison · {c.tensions.onlyB.join(", ") || "None"}</p>
  </section>;
}

export function Findings({node, stress}:{node: TreeNode; stress:(key:string)=>void}) {
  const findings = node.result?.findings ?? [];
  return <section className="analyst"><div className="label">Analyst brief</div>
    {findings.length ? findings.map(f => <article key={f.id}>
      <small>{f.type} · {basisNames[f.basis]}</small><h3>{f.headline}</h3>
      {f.signal && <p><b>Watch </b>{f.signal}</p>}
      <details><summary>Basis and implications</summary><p>{f.why}</p><p>{f.records}</p>{f.share != null && <p>{Math.round(f.share*100)}% of this quarter’s simulated runs.</p>}</details>
      {node.parentId && node.result?.occurrences.some(o=>o.key===f.id) && <button className="link" onClick={()=>stress(f.id)}>Stress-test this outcome ↗</button>}
    </article>) : <p>Run a decision to see which reactions and dependencies deserve the board’s attention.</p>}
  </section>;
}
