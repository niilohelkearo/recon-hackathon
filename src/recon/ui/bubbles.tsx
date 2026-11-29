// Bubble UI: the playable decision tree (center), the Threats cloud (left), the AI analysis cloud + Ask AI (right),
// and the small popups for previewing a decision or picking from all options.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pathTo, previewDecision, quarterLabel, type Category, type OptionView, type Scenario, type Tree, type TreeNode } from "../engine";
import { answer, blindSpots, PRESETS } from "./ask";
import { Basis, CATEGORY, fmt } from "./panels";

const COL = 210; // horizontal distance between quarters
const ROW = 118; // vertical slot per leaf
const PAD = 90;
const GAP = 116; // vertical spacing of the next-decision bubbles

interface Pos { x: number; y: number }

/** Tidy tree layout: x by depth, y by leaf order; parents centred on their children. */
function layout(tree: Tree): { pos: Record<string, Pos>; w: number; h: number } {
  const pos: Record<string, Pos> = {};
  let slot = 0;
  let maxDepth = 0;
  const walk = (id: string, depth: number): number => {
    const n = tree.nodes[id];
    maxDepth = Math.max(maxDepth, depth);
    let y: number;
    if (!n.children.length) y = slot++ * ROW;
    else {
      const ys = n.children.map((c) => walk(c, depth + 1));
      y = (ys[0] + ys[ys.length - 1]) / 2;
    }
    pos[id] = { x: PAD + depth * COL, y: PAD + y };
    return y;
  };
  walk(tree.rootId, 0);
  return { pos, w: PAD * 2 + (maxDepth + 1) * COL + 120, h: PAD * 2 + Math.max(1, slot) * ROW };
}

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
export function BubbleTree(props: {
  sc: Scenario;
  tree: Tree;
  active: string;
  onSelect: (id: string) => void;
  onPreview: (id: string) => void;
  onMore: () => void;
  onContinue: () => void;
  compareSel: string[];
  busy: boolean;
}) {
  const { sc, tree, active } = props;
  const { pos, w, h } = useMemo(() => layout(tree), [tree]);
  const onPath = new Set(pathTo(tree, active).map((n) => n.id));
  const [hover, setHover] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const node = tree.nodes[active];
  const suggested = (node.result?.options ?? []).filter((o) => o.suggested && o.feasible).slice(0, 3);
  // "Next" bubbles sit one column to the right of the active node, below any children it already has.
  const a = pos[active];
  const childYs = node.children.map((c) => pos[c].y);
  const startY = childYs.length ? Math.max(...childYs) + ROW : a.y - ((suggested.length + 1) * GAP) / 2;
  const raw = [...suggested.map((o) => ({ kind: "opt" as const, o })), { kind: "more" as const }, { kind: "cont" as const }].map((x, i) => ({ ...x, x: a.x + COL + 20, y: startY + i * GAP }));
  // Shift everything down if the next bubbles would start above the canvas.
  const shift = Math.max(0, PAD - Math.min(...raw.map((n) => n.y)));
  const P = (id: string): Pos => ({ x: pos[id].x, y: pos[id].y + shift });
  const next = raw.map((n) => ({ ...n, y: n.y + shift }));
  const A = P(active);
  const H = Math.max(h + shift, ...next.map((n) => n.y + 80));
  const W = Math.max(w, a.x + COL + 160);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, A.x - el.clientWidth / 2 + COL / 2), top: Math.max(0, A.y - el.clientHeight / 2), behavior: "smooth" });
  }, [active, A.x, A.y]);

  const link = (p: Pos, q: Pos) => `M${p.x},${p.y} C${(p.x + q.x) / 2},${p.y} ${(p.x + q.x) / 2},${q.y} ${q.x},${q.y}`;
  const hn = hover ? tree.nodes[hover] : null;
  return (
    <div className="bt-wrap" ref={box}>
      <div className="bt-canvas" style={{ width: W, height: H }}>
        <svg className="bt-links" width={W} height={H}>
          {Object.values(tree.nodes).filter((n) => n.parentId).map((n) => (
            <path key={n.id} d={link(P(n.parentId!), P(n.id))} className={onPath.has(n.id) ? "on" : ""} />
          ))}
          {next.map((x, i) => <path key={`n${i}`} d={link(A, x)} className="next" />)}
        </svg>
        {Object.values(tree.nodes).map((n, i) => {
          const p = P(n.id);
          const d = n.decisionId ? sc.decisions.find((x) => x.id === n.decisionId) : null;
          const cls = n.id === active ? "active" : onPath.has(n.id) ? "path" : "explored";
          const tens = n.state.tensions.length;
          return (
            <button
              key={n.id}
              className={`bt-bubble ${cls} k-${n.kind} ${d ? `c-${d.category}` : ""} ${props.compareSel.includes(n.id) ? "cmp" : ""}`}
              style={{ left: p.x, top: p.y, animationDelay: `${(i % 7) * -0.9}s` }}
              onClick={() => props.onSelect(n.id)}
              onMouseEnter={() => setHover(n.id)}
              onMouseLeave={() => setHover(null)}
            >
              <span className="bt-q">{n.kind === "root" ? quarterLabel(sc, 0) : quarterLabel(sc, n.state.quarter)}</span>
              <span className="bt-t">{shortTitle(sc, n)}</span>
              {tens > 0 && <span className="bt-badge" title="Internal tension">{tens}</span>}
            </button>
          );
        })}
        {next.map((x, i) =>
          x.kind === "opt" ? (
            <button key={`x${i}`} className={`bt-bubble next c-${x.o.category}`} style={{ left: x.x, top: x.y, animationDelay: `${i * -1.3}s` }} onClick={() => props.onPreview(x.o.id)} title={x.o.reason}>
              <span className="bt-q">Suggested</span>
              <span className="bt-t">{x.o.title}</span>
            </button>
          ) : x.kind === "more" ? (
            <button key="more" className="bt-bubble next more" style={{ left: x.x, top: x.y }} onClick={props.onMore}>
              <span className="bt-t">All options…</span>
            </button>
          ) : (
            <button key="cont" className="bt-bubble next cont" style={{ left: x.x, top: x.y }} onClick={props.onContinue} disabled={props.busy}>
              <span className="bt-t">{props.busy ? "Simulating…" : "Wait a quarter"}</span>
            </button>
          ),
        )}
        {hn && (
          <div className="bt-hover" style={{ left: P(hn.id).x + 70, top: P(hn.id).y - 30 }}>
            <div className="bt-hover-q">{hn.kind === "root" ? "Starting point" : quarterLabel(sc, hn.state.quarter)}</div>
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

/** Small card for the selected node: change it (with replay) or compare. */
export function Inspector({ sc, node, onChange, onCompare, cmpOn }: { sc: Scenario; node: TreeNode; onChange: () => void; onCompare: () => void; cmpOn: boolean }) {
  if (node.kind === "root") return <div className="insp"><b>{sc.company} · starting point</b><span className="rc-small rc-muted">Pick a glowing bubble to make the first decision.</span></div>;
  return (
    <div className="insp">
      <span className="rc-small rc-muted">{quarterLabel(sc, node.state.quarter)} · selected</span>
      <b>{shortTitle(sc, node)}</b>
      {node.notes.map((t) => <span key={t} className="rc-note rc-small">{t}</span>)}
      <div className="insp-a">
        <button className="rc-link" onClick={onChange}>Try another decision here</button>
        <button className={`rc-link ${cmpOn ? "on" : ""}`} onClick={onCompare}>{cmpOn ? "Selected for compare" : "Compare"}</button>
      </div>
    </div>
  );
}
