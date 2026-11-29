// Bubble UI: the playable decision tree (center), the Threats cloud (left), the AI analysis cloud + Ask AI (right),
// and the small popups for previewing a decision or picking from all options.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pathTo, previewDecision, type Category, type OptionView, type Scenario, type Tree, type TreeNode } from "../engine";
import { answer, blindSpots, PRESETS } from "./ask";
import { matchDecisions } from "./freeText";
import { Basis, CATEGORY, fmt } from "./panels";

const COL = 210; // horizontal distance between quarters
const ROW = 118; // vertical slot per leaf
const PAD = 90;

interface Pos { x: number; y: number }

/** The 3 biggest changes vs the parent, in plain words (for the hover card). */
function changes(sc: Scenario, tree: Tree, n: TreeNode): string[] {
  const p = n.parentId ? tree.nodes[n.parentId] : null;
  if (!p) return [];
  return sc.vars
    .filter((v) => v.show !== false && v.group !== "hidden")
    .map((v) => ({ v, d: (n.state.v[v.id] ?? 0) - (p.state.v[v.id] ?? 0) }))
    .filter((x) => Math.abs(x.d) / x.v.scale >= 0.25)
    .sort((a, b) => Math.abs(b.d) / b.v.scale - Math.abs(a.d) / a.v.scale)
    .slice(0, 3)
    .map(({ v, d }) => `${v.label} ${d > 0 ? "+" : "−"}${fmt(v, Math.abs(d))}`);
}

function shortTitle(sc: Scenario, n: TreeNode): string {
  if (n.kind === "root") return "Start";
  if (n.kind === "continue") return "Continue";
  if (n.kind === "stress") return n.label.replace(/^Stress test · /, "Stress: ");
  return sc.decisions.find((d) => d.id === n.decisionId)?.title ?? "";
}

// ---------------- Center: playable tree ----------------
/** The options offered as bubbles at a node: the Analyst's suggestions first, then other feasible ones (one per category), max 4. */
export function topOptions(node: TreeNode): OptionView[] {
  const opts = (node.result?.options ?? []).filter((o) => o.feasible);
  const out = opts.filter((o) => o.suggested);
  for (const o of opts) if (out.length < 4 && !out.includes(o) && !out.some((x) => x.category === o.category)) out.push(o);
  for (const o of opts) if (out.length < 4 && !out.includes(o)) out.push(o);
  return out.slice(0, 4);
}

type Item =
  | { id: string; kind: "node" }
  | { id: string; kind: "ghost" | "next"; at: string; opt: OptionView }
  | { id: string; kind: "more" | "own" | "cont"; at: string };

export function BubbleTree(props: {
  sc: Scenario;
  tree: Tree;
  active: string;
  onSelect: (id: string) => void;
  onPreview: (id: string) => void;
  onPreviewAt: (nodeId: string, id: string) => void;
  onMore: (at: string) => void;
  onOwn: (at: string) => void;
  onContinue: (at: string) => void;
  compareSel: string[];
  busy: boolean;
}) {
  const { sc, tree, active } = props;
  // Every decision point keeps its offered options: taken ones are real nodes, the others float as ghosts.
  const { pos, items, parent, W, H } = useMemo(() => {
    const items: Record<string, Item> = {};
    const parent: Record<string, string> = {};
    const kids = (id: string): string[] => {
      const n = tree.nodes[id];
      const out: string[] = [];
      const taken = new Set<string>();
      if (n.children.length || id === active) {
        for (const o of topOptions(n)) {
          const real = n.children.find((c) => tree.nodes[c].decisionId === o.id && tree.nodes[c].kind === "decision");
          if (real) { out.push(real); taken.add(real); continue; }
          const vid = `${id === active ? "n" : "g"}:${id}:${o.id}`;
          items[vid] = { id: vid, kind: id === active ? "next" : "ghost", at: id, opt: o };
          out.push(vid);
        }
      }
      const cont = n.children.find((c) => tree.nodes[c].kind === "continue");
      for (const c of n.children) if (!taken.has(c) && c !== cont) out.push(c);
      if (n.children.length || id === active) {
        for (const k of ["own", "more", "cont"] as const) {
          if (k === "cont" && cont) { out.push(cont); continue; }
          const vid = `${k}:${id}`;
          items[vid] = { id: vid, kind: k, at: id };
          out.push(vid);
        }
      }
      out.forEach((c) => (parent[c] = id));
      return out;
    };
    const pos: Record<string, Pos> = {};
    let slot = 0;
    let maxDepth = 0;
    const walk = (id: string, depth: number): number => {
      if (!items[id]) items[id] = { id, kind: "node" };
      maxDepth = Math.max(maxDepth, depth);
      const ch = items[id].kind === "node" ? kids(id) : [];
      let y: number;
      if (!ch.length) {
        y = slot;
        slot += items[id].kind === "ghost" || (items[id].kind !== "node" && items[id].kind !== "next" && (items[id] as { at: string }).at !== active) ? ROW * 0.62 : ROW;
      }
      else {
        const ys = ch.map((c) => walk(c, depth + 1));
        y = (ys[0] + ys[ys.length - 1]) / 2;
      }
      pos[id] = { x: PAD + depth * COL, y: PAD + y };
      return y;
    };
    walk(tree.rootId, 0);
    return { pos, items, parent, W: PAD * 2 + (maxDepth + 1) * COL + 120, H: PAD * 2 + Math.max(ROW, slot) };
  }, [tree, active]);
  const onPath = new Set(pathTo(tree, active).map((n) => n.id));
  const [hover, setHover] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const A = pos[active];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, A.x - el.clientWidth / 2 + COL / 2), top: Math.max(0, A.y - el.clientHeight / 2), behavior: "smooth" });
  }, [active, A.x, A.y]);

  const link = (p: Pos, q: Pos) => `M${p.x},${p.y} C${(p.x + q.x) / 2},${p.y} ${(p.x + q.x) / 2},${q.y} ${q.x},${q.y}`;
  const hn = hover && tree.nodes[hover] ? tree.nodes[hover] : null;
  const all = Object.values(items);
  return (
    <div className="bt-wrap" ref={box}>
      <div className="bt-canvas" style={{ width: W, height: H }}>
        <svg className="bt-links" width={W} height={H}>
          {all.filter((it) => parent[it.id]).map((it) => (
            <path key={it.id} d={link(pos[parent[it.id]], pos[it.id])} className={it.kind === "node" ? (onPath.has(it.id) ? "on" : "") : it.kind === "ghost" ? "ghost" : "next"} />
          ))}
        </svg>
        {all.map((it, i) => {
          const p = pos[it.id];
          if (it.kind === "node") {
            const n = tree.nodes[it.id];
            const d = n.decisionId ? sc.decisions.find((x) => x.id === n.decisionId) : null;
            const cls = n.id === active ? "active" : onPath.has(n.id) ? "path" : "explored";
            const tens = n.state.tensions.length;
            return (
              <button
                key={it.id}
                className={`bt-bubble ${cls} k-${n.kind} ${d ? `c-${d.category}` : ""} ${props.compareSel.includes(n.id) ? "cmp" : ""}`}
                style={{ left: p.x, top: p.y, animationDelay: `${(i % 7) * -0.9}s` }}
                onClick={() => props.onSelect(n.id)}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover(null)}
              >
                <span className="bt-t">{shortTitle(sc, n)}</span>
                {tens > 0 && <span className="bt-badge" title="Internal tension">{tens}</span>}
              </button>
            );
          }
          if (it.kind === "ghost" || it.kind === "next")
            return (
              <button
                key={it.id}
                className={`bt-bubble ${it.kind} c-${it.opt.category}`}
                style={{ left: p.x, top: p.y, animationDelay: `${(i % 5) * -1.3}s` }}
                onClick={() => (it.kind === "next" ? props.onPreview(it.opt.id) : props.onPreviewAt(it.at, it.opt.id))}
                title={it.kind === "ghost" ? "Not chosen here: click to try it" : it.opt.reason ?? it.opt.summary}
              >
                {it.opt.suggested && it.kind === "next" && <span className="bt-q">Suggested</span>}
                <span className="bt-t">{it.opt.title}</span>
              </button>
            );
          if (it.kind === "own")
            return (
              <button key={it.id} className={`bt-bubble ${it.at === active ? "next" : "ghost"} own`} style={{ left: p.x, top: p.y }} onClick={() => props.onOwn(it.at)}>
                <span className="bt-t">Write your own…</span>
              </button>
            );
          return it.kind === "more" ? (
            <button key={it.id} className={`bt-bubble ${it.at === active ? "next" : "ghost"} more`} style={{ left: p.x, top: p.y }} onClick={() => props.onMore(it.at)}>
              <span className="bt-t">All options…</span>
            </button>
          ) : (
            <button key={it.id} className={`bt-bubble ${it.at === active ? "next" : "ghost"} cont`} style={{ left: p.x, top: p.y }} onClick={() => props.onContinue(it.at)} disabled={props.busy}>
              <span className="bt-t">{props.busy ? "Simulating…" : "Wait and see"}</span>
            </button>
          );
        })}
        {hn && (
          <div className="bt-hover" style={{ left: pos[hn.id].x + 70, top: pos[hn.id].y - 30 }}>
            {hn.kind === "root" && <div className="bt-hover-q">Starting point</div>}
            <b>{shortTitle(sc, hn)}</b>
            {hn.result?.headline && hn.kind !== "root" && <p>{hn.result.headline.split(" → ")[1] ?? hn.result.headline}</p>}
            {changes(sc, tree, hn).length > 0 && <p className="bt-chg">{changes(sc, tree, hn).join(" · ")}</p>}
            {hn.result?.findings[0] && <p className="bt-why">Why it matters: {hn.result.findings[0].headline}</p>}
            <p className="bt-hint">{hn.id === active ? "Pick a glowing bubble on the right to decide next" : "Click to continue from here"}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- Left: threats cloud ----------------
export function ThreatsCloud({ node, onStress }: { node: TreeNode; onStress: (key: string) => void }) {
  const [open, setOpen] = useState(true);
  const threats = (node.result?.occurrences ?? [])
    .filter((o) => o.impactCash < -0.05 || o.impactCaps < -0.5)
    .sort((a, b) => b.share * (Math.abs(b.impactCash) / 3 + Math.abs(b.impactCaps) / 5) - a.share * (Math.abs(a.impactCash) / 3 + Math.abs(a.impactCaps) / 5));
  return (
    <aside className={`cloud threats ${open ? "open" : ""}`}>
      <button className="cloud-head" onClick={() => setOpen(!open)}>
        <span className="cloud-orb red">{threats.length}</span>
        <span><b>Threats</b><br /><span className="rc-muted rc-small">{open ? "in this situation" : "click to open"}</span></span>
      </button>
      {open && (
        <div className="cloud-body">
          {!threats.length && <p className="rc-muted rc-small">No threat appears in at least 8 % of the simulated runs here.</p>}
          {threats.map((o) => (
            <div key={o.key} className="th-item" style={{ ["--s" as string]: `${Math.round(o.share * 100)}%` }}>
              <div className="th-bar" />
              <b>{o.title}</b>
              <div className="rc-small"><Basis b={o.basis} share={o.share} />{o.inSettled && <span className="rc-tag"> happened</span>}</div>
              {o.signal && <div className="rc-small rc-signal">Watch: {o.signal}</div>}
              {!o.inSettled && node.parentId && <button className="rc-link" onClick={() => onStress(o.key)}>What if it happens?</button>}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

// ---------------- Right: AI analysis cloud + Ask AI ----------------
/** Always-on briefing for the current situation: risks, tensions, what lands next, assumptions, weak capabilities, blind spots. */
function keepInMind(sc: Scenario, node: TreeNode): { kind: string; text: string }[] {
  const out: { kind: string; text: string }[] = [];
  const name = (id: string) => sc.actors.find((a) => a.id === id)?.name ?? id;
  const risks = (node.result?.occurrences ?? []).filter((o) => o.impactCash < -0.05 || o.impactCaps < -0.5).sort((a, b) => b.share - a.share).slice(0, 2);
  for (const o of risks) out.push({ kind: "risk", text: `${o.title} (${Math.round(o.share * 100)} % of runs, ${o.basis}).` });
  for (const t of node.state.tensions) out.push({ kind: "tension", text: `${name(t.a)} and ${name(t.b)} pull in different directions; it costs alignment and decision speed until resolved.` });
  for (const p of node.state.pending.filter((x) => x.note).slice(0, 2)) out.push({ kind: "coming", text: `${p.note} — takes effect in ${p.due - node.state.quarter} quarter(s).` });
  const d = node.decisionId ? sc.decisions.find((x) => x.id === node.decisionId) : null;
  for (const a of d?.assumptions ?? []) out.push({ kind: "assumption", text: a.text });
  const weak = sc.vars.filter((v) => v.group === "capabilities" && (node.state.v[v.id] ?? 0) < 35).sort((a, b) => (node.state.v[a.id] ?? 0) - (node.state.v[b.id] ?? 0)).slice(0, 2);
  for (const v of weak) out.push({ kind: "weak spot", text: `${v.label} is low (${Math.round(node.state.v[v.id] ?? 0)}/100): ${v.hint ?? ""}.` });
  const bs = blindSpots(sc, node).underexplored.filter((x) => x.relevant).slice(0, 2);
  if (bs.length) out.push({ kind: "blind spot", text: `Not in your records but relevant here: ${bs.map((x) => x.label.toLowerCase()).join(", ")}.` });
  const ebit = node.state.v.ebitQ ?? 0;
  if (!out.length) out.push({ kind: "status", text: `Quarterly result ${ebit >= 0 ? "+" : "−"}${Math.abs(ebit).toFixed(2)} M€; no material risk or tension in this situation.` });
  return out.slice(0, 6);
}
export function AnalysisCloud({ sc, node, onPreview }: { sc: Scenario; node: TreeNode; onPreview: (id: string) => void }) {
  const r = node.result;
  const b = useMemo(() => blindSpots(sc, node), [sc, node]);
  const title = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  const chip = (x: { id: string; label: string; relevant: boolean }) => <span key={x.id} className={`bs-chip ${x.relevant ? "rel" : ""}`}>{x.label}</span>;
  return (
    <section className="cloud analysis open">
      <div className="cloud-head static">
        <span className="cloud-orb ai">AI</span>
        <span><b>AI analysis</b><br /><span className="rc-muted rc-small">AI-assisted · reads the simulation and your leadership records</span></span>
      </div>
      <div className="cloud-body">
        {!r?.findings.length && <p className="rc-muted rc-small">Nothing here goes beyond what the leadership records already cover.</p>}
        {r?.findings.map((f) => (
          <article key={f.id} className={`ai-item t-${f.type}`}>
            <div className="rc-insight-top"><span className="rc-type">{f.type === "blocked" ? "not possible yet" : f.type}</span><Basis b={f.basis} share={f.share} /></div>
            <b>{f.headline}</b>
            <p className="rc-small">{f.why.split(". ")[0]}.</p>
            <p className="ai-rec">{f.coverage <= 0.1 ? "Blind spot? Your records treat part of this as safe" : f.coverage <= 0.3 ? "Blind spot? Not in your records" : f.coverage < 0.8 ? "Only mentioned in your records" : "Already well discussed"} — {f.records}</p>
            {f.addressedBy.length > 0 && <div className="rc-addr">{f.addressedBy.map((id) => <button key={id} className="rc-chip" onClick={() => onPreview(id)}>{title(id)}</button>)}</div>}
          </article>
        ))}
        <div className="kim">
          <div className="bs-h">Keep in mind now</div>
          <ul>{keepInMind(sc, node).map((k, i) => <li key={i} className={`k-${k.kind}`}><span className="kim-k">{k.kind}</span>{k.text}</li>)}</ul>
        </div>
        <div className="bs">
          <div className="bs-h">What leadership may be missing</div>
          <p className="rc-small rc-muted">Bright = touched by this situation.</p>
          <div className="bs-row"><span className="bs-l under">Not in records</span>{b.underexplored.map(chip)}</div>
          <div className="bs-row"><span className="bs-l assumed">Assumed fine</span>{b.assumed.map(chip)}</div>
          <div className="bs-row"><span className="bs-l some">Only mentioned</span>{b.mentioned.map(chip)}</div>
          <div className="bs-row"><span className="bs-l done">Well discussed</span>{b.considered.map(chip)}</div>
        </div>
      </div>
    </section>
  );
}

export function AskAI({ sc, node }: { sc: Scenario; node: TreeNode }) {
  const [q, setQ] = useState("");
  const [log, setLog] = useState<{ q: string; a: string }[]>([]);
  useEffect(() => setLog([]), [node.id]);
  const ask = (text: string) => {
    if (!text.trim()) return;
    setLog((l) => [...l.slice(-2), { q: text, a: answer(sc, node, text) }]);
    setQ("");
  };
  return (
    <section className="cloud ask open">
      <div className="ask-h"><span className="cloud-orb ai small">?</span><b>Ask AI</b><span className="rc-muted rc-small">answers from the simulation, no live model</span></div>
      {log.map((x, i) => (
        <div key={i} className="ask-qa"><div className="ask-q">{x.q}</div><div className="ask-a">{x.a}</div></div>
      ))}
      <div className="ask-presets">{PRESETS.map((p) => <button key={p} className="rc-chip" onClick={() => ask(p)}>{p}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about risks, blind spots, next steps…" />
      </form>
    </section>
  );
}

// ---------------- Popups ----------------
export function DecisionPopup(props: { sc: Scenario; node: TreeNode; id: string; busy: boolean; changing: boolean; onDecide: (id: string) => void; onClose: () => void }) {
  const { sc, node, id } = props;
  const d = sc.decisions.find((x) => x.id === id)!;
  const p = useMemo(() => previewDecision(sc, node.state, id), [sc, node, id]);
  return (
    <div className="pop-back" onClick={props.onClose}>
      <div className="pop" onClick={(e) => e.stopPropagation()}>
        <div className="rc-insight-top"><span className={`rc-cat c-${d.category}`}>{CATEGORY[d.category]}</span><button className="rc-link" onClick={props.onClose}>Close</button></div>
        <h3>{d.title}</h3>
        <p className="rc-muted">{d.summary}</p>
        {d.consequences && <ul className="rc-list">{d.consequences.map((c) => <li key={c}>{c}</li>)}</ul>}
        {p.affected.length > 0 && (
          <div className="pop-aff">
            {p.affected.map((a) => (
              <span key={a.actorId} className={`pop-actor ${a.delta >= 0 ? "up" : "down"}`} title={a.via.length ? `via ${a.via.join(", ")}` : "enters the game"}>
                {a.delta >= 0 ? "▲" : "▼"} {a.name}
              </span>
            ))}
          </div>
        )}
        {p.lands.length > 0 && <p className="rc-small rc-muted">Takes effect later: {p.lands.map((l) => `${l.label} (+${l.delay} q)`).join(" · ")}</p>}
        {d.assumptions?.map((a) => <p key={a.text} className="rc-small"><Basis b={a.basis} /> {a.text}</p>)}
        {p.blockedBy.length ? (
          <p className="rc-blocked">Not possible now: {p.blockedBy.join("; ")}</p>
        ) : (
          <button className="rc-btn" disabled={props.busy} onClick={() => props.onDecide(id)}>{props.busy ? "Simulating…" : props.changing ? "Use this decision instead" : "Decide and play the quarter"}</button>
        )}
      </div>
    </div>
  );
}

export function OptionsPopup({ options, onPick, onClose, title }: { options: OptionView[]; onPick: (id: string) => void; onClose: () => void; title: string }) {
  const [cat, setCat] = useState<Category | "all">("all");
  const shown = options.filter((o) => (cat === "all" || o.category === cat) && !o.blockedBy.includes("Already decided on this path"));
  shown.sort((a, b) => Number(b.suggested) - Number(a.suggested) || Number(b.feasible) - Number(a.feasible));
  return (
    <div className="pop-back" onClick={onClose}>
      <div className="pop wide" onClick={(e) => e.stopPropagation()}>
        <div className="rc-insight-top"><b>{title}</b><button className="rc-link" onClick={onClose}>Close</button></div>
        <div className="rc-cats">
          {(["all", ...Object.keys(CATEGORY)] as (Category | "all")[]).map((c) => (
            <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c === "all" ? "All" : CATEGORY[c]}</button>
          ))}
        </div>
        <div className="opt-grid">
          {shown.map((o) => (
            <button key={o.id} className={`opt-bubble c-${o.category} ${o.feasible ? "" : "blocked"} ${o.suggested ? "sugg" : ""}`} onClick={() => onPick(o.id)}>
              <span className="opt-t">{o.title}</span>
              <span className="opt-s">{o.feasible ? o.reason ?? o.summary : o.blockedBy[0]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Write your own decision: free text is matched to the closest modelled decisions; the user picks one to preview. */
export function OwnDecisionPopup({ sc, options, onPick, onClose }: { sc: Scenario; options: OptionView[]; onPick: (id: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const matches = done ? matchDecisions(sc, options, text) : [];
  return (
    <div className="pop-back" onClick={onClose}>
      <div className="pop" onClick={(e) => e.stopPropagation()}>
        <div className="rc-insight-top"><b>Write your own decision</b><button className="rc-link" onClick={onClose}>Close</button></div>
        <p className="rc-small rc-muted">Describe the move in your own words (English or Finnish). ReCon maps it to the closest decision it can simulate and shows the mapping before anything runs.</p>
        <form onSubmit={(e) => { e.preventDefault(); setDone(true); }}>
          <textarea className="own-input" rows={3} value={text} onChange={(e) => { setText(e.target.value); setDone(false); }} placeholder="e.g. Hire a local country manager who knows the Finnish market" autoFocus />
          <button className="rc-btn" type="submit" disabled={text.trim().length < 3}>Find the matching decision</button>
        </form>
        {done && !matches.length && <p className="rc-blocked">No modelled decision matches this yet. Try other words, or pick from All options.</p>}
        {matches.length > 0 && (
          <div className="own-matches">
            <span className="rc-small rc-muted">Closest decisions the simulation can run:</span>
            {matches.map((o) => (
              <button key={o.id} className={`opt-bubble c-${o.category} ${o.feasible ? "" : "blocked"}`} onClick={() => onPick(o.id)}>
                <span className="opt-t">{o.title}</span>
                <span className="opt-s">{o.feasible ? o.summary : o.blockedBy[0]}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
