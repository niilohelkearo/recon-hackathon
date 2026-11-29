import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { optionsAt, previewDecision, quarterLabel, type Tree, type TreeNode } from "../engine";
import { boardMemo } from "../report";
import { Comparison, Evidence, Findings } from "./Panels";
import { apply, basisNames, categoryNames, formatValue, fresh, restore, save, scenario, titleOf } from "./study";
import "@fontsource/inter-tight/400.css";
import "@fontsource/inter-tight/600.css";
import "./study.css";

function Branches({tree, id, current, go}: {tree: Tree; id:string; current:string; go:(id:string)=>void}) {
  const n = tree.nodes[id];
  return <li><button className={id === current ? "node active" : "node"} aria-current={id === current ? "step" : undefined} aria-label={titleOf(n)} onClick={()=>go(id)}>
    <small>{quarterLabel(scenario,n.state.quarter)}</small><span>{titleOf(n)}</span></button>
    {n.children.length>0 && <ul>{n.children.map(child=><Branches key={child} tree={tree} id={child} current={current} go={go}/>)}</ul>}</li>;
}

function Decision({node, tree, run}:{node:TreeNode; tree:Tree; run:(id:string|null)=>void}) {
  const choices = optionsAt(scenario,tree,node.id);
  const first = choices.find(o=>o.suggested && o.feasible) ?? choices.find(o=>o.feasible);
  const [selected,setSelected] = useState(first?.id ?? "");
  const choice = choices.find(o=>o.id===selected);
  const preview = choice ? previewDecision(scenario,node.state,choice.id) : null;
  const def = scenario.decisions.find(d=>d.id===selected);
  return <section className="decision"><div className="label">Next quarter</div><h2>Explore a decision</h2>
    <label htmlFor="decision">Decision to explore</label><select id="decision" value={selected} onChange={e=>setSelected(e.target.value)}>
      {Object.entries(categoryNames).map(([id,name])=><optgroup label={name} key={id}>{choices.filter(o=>o.category===id).map(o=><option value={o.id} key={o.id}>{o.title}{o.feasible ? "" : " · blocked"}</option>)}</optgroup>)}
      <option value="">Continue without a new decision</option></select>
    <p>{choice?.summary ?? "Let existing commitments and stakeholder responses play out for one more quarter."}</p>
    {choice && !choice.feasible && <div className="block"><b>Requirements</b><ul>{choice.blockedBy.map(b=><li key={b}>{b}</li>)}</ul></div>}
    {choice && <details><summary>Preview effects</summary>
      {def?.consequences?.map(c=><p key={c}>{c}</p>)}
      {preview?.affected.slice(0,4).map(a=><p key={a.actorId}><b>{a.name}</b> · {a.delta<0 ? "loses" : "gains"} on {a.via.join(" and ") || "its objectives"}.</p>)}
      {preview?.lands.map((l,i)=><p key={i}>{l.label} · after {l.delay} quarter(s)</p>)}
      {def?.assumptions?.map(a=><p key={a.text}>{basisNames[a.basis]} · {a.text}</p>)}
      {!preview?.affected.length && !def?.consequences?.length && !preview?.lands.length && !def?.assumptions?.length && <p>Actor reactions are calculated during the quarter.</p>}
    </details>}
    <button className="primary" disabled={Boolean(choice && !choice.feasible)} onClick={()=>run(selected || null)}>Run decision <span aria-hidden>→</span></button>
  </section>;
}

function Position({node,parent}:{node:TreeNode;parent?:TreeNode}) {
  const kpis = ["cumCash","headcount","marketInsight","decisionSpeed"];
  const caps = scenario.vars.filter(v=>v.group==="capabilities");
  const events = node.state.log.filter(l=>l.quarter===node.state.quarter);
  return <><div className="label">Selected position · {quarterLabel(scenario,node.state.quarter)}</div>
    <h2>{titleOf(node)}</h2>
    <p className="intro">{node.kind==="root" ? scenario.question : node.result?.headline}</p>
    <div className="metrics">{kpis.map(id=>{
      const v=scenario.vars.find(x=>x.id===id)!;
      const diff=parent ? node.state.v[id]-parent.state.v[id] : null;
      return <div key={id}><span>{v.label}</span><strong>{formatValue(node.state.v[id],v.digits,v.unit)}</strong><small>{diff===null ? "Starting estimate" : `${diff>0?"+":""}${formatValue(diff,v.digits,v.unit)} vs prior quarter`}</small></div>;
    })}</div>
    <div className="sectionhead"><h3>Organisational readiness</h3><small>Model scores / 100</small></div>
    <div className="bars">{caps.map(v=><div className="bar" key={v.id} title={v.hint}><span>{v.label}</span><progress max={100} value={node.state.v[v.id]} aria-label={v.label}/><b>{Math.round(node.state.v[v.id])}</b></div>)}</div>
    {node.parentId && <details className="detail"><summary>What happened this quarter</summary><ul>{events.map((l,i)=><li key={i}>{l.text}</li>)}</ul></details>}
    {node.state.pending.length>0 && <details className="detail"><summary>Pending effects ({node.state.pending.length})</summary><ul>{node.state.pending.map((p,i)=><li key={i}>{quarterLabel(scenario,p.due)} · {p.note ?? scenario.vars.find(v=>v.id===p.path)?.label ?? p.path}</li>)}</ul></details>}
    {node.notes.map(t=><p key={t}>{t}</p>)}
  </>;
}

function downloadMemo(tree:Tree, id:string) {
  const content = boardMemo(scenario,tree,id);
  const url = URL.createObjectURL(new Blob([content],{type:"text/markdown;charset=utf-8"}));
  const a = document.createElement("a");
  a.href=url;
  a.download=`recon-finland-${id}.md`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Board(){
  const [session,setSession]=useState(restore);
  const [page,setPage]=useState("Decision board");
  const [resetting,setResetting]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{try{save(session);}catch{setError("This session could not be saved in browser storage.");}},[session]);
  const {tree,current}=session;
  const node=tree.nodes[current];
  function go(id:string){setSession({...session,current:id});setPage("Decision board");setError("");}
  function next(decision:string|null,occurrence?:string){
    try{setSession(apply(session,occurrence?{from:current,occurrence}:{from:current,decision}));setError("");}
    catch(e){setError(e instanceof Error?e.message:"Could not apply the decision.");}
  }
  return <><header><div className="brand">ReCon<span>◒</span></div><div className="workspace">Strategy workspace</div><nav aria-label="Study views">{["Decision board","Compare paths","Evidence"].map(tab=><button className={page===tab?"tab selected":"tab"} key={tab} aria-current={tab===page?"page":undefined} onClick={()=>setPage(tab)}>{tab}</button>)}</nav></header>
    <div className="layout"><aside className="rail"><div className="label">Decision history</div>
      <ul className="tree"><Branches tree={tree} id={tree.rootId} current={current} go={go}/></ul>
      <div className="railfoot"><button className="railbtn" onClick={()=>downloadMemo(tree,current)}>Download board memo ↓</button>
      {resetting ? <div><p>Clear this study’s saved paths?</p><button className="railbtn" onClick={()=>{setSession(fresh());setPage("Decision board");setResetting(false);setError("");}}>Start new session</button> <button className="railbtn" onClick={()=>setResetting(false)}>Cancel</button></div> : <button className="railbtn" onClick={()=>setResetting(true)}>New session</button>}</div>
    </aside><main><div className="mast"><div className="label">Market entry study</div><h1>Thansen <i>in Finland</i></h1><p>Nordic automotive retail <span> / </span> Hypothetical expansion</p></div>
      {error && <p role="alert" className="block">{error}</p>}
      {page==="Decision board" ? <div className="board"><div className="position"><Position node={node} parent={node.parentId ? tree.nodes[node.parentId] : undefined}/></div>
        <div className="right"><Decision key={current} node={node} tree={tree} run={id=>next(id)}/><Findings node={node} stress={key=>next(null,key)}/></div></div>
        : page==="Evidence" ? <Evidence/> : <Comparison key={current} tree={tree} active={node}/>}
      <footer>Simulated outcomes · Synthetic leadership records · Offline model</footer></main></div></>;
}
createRoot(document.getElementById("root")!).render(<Board/>);
