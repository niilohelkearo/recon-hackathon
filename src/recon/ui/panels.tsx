// Panels of the desktop UI: decision tree, situation, analyst (insights / threats / data), decision picker, compare.
import { useMemo, useState, type ReactElement } from "react";
import { compare, pathTo, previewDecision, quarterLabel, type Category, type Finding, type Occurrence, type OptionView, type Scenario, type Tree, type TreeNode, type VarDef } from "../engine";
import { targetGap, utility } from "../engine/state";

export const CATEGORY: Record<Category, string> = {
  physical: "Physical",
  people: "People & HR",
  language: "Language & culture",
  legal: "Legal & contracts",
  governance: "Governance",
  commercial: "Commercial",
};
const BASIS = { empirical: "Empirical", model: "Model", assumption: "Assumption" } as const;

export function fmt(v: VarDef | undefined, x: number): string {
  const d = v?.digits ?? 1;
  return `${x.toFixed(d)}${v?.unit ? (v.unit === "%" ? " %" : ` ${v.unit}`) : ""}`;
}
function Delta({ v, d }: { v?: VarDef; d: number }) {
  const eps = 0.5 * Math.pow(10, -(v?.digits ?? 1));
  if (Math.abs(d) < eps) return <span className="rc-delta">·</span>;
  const good = v?.goodUp === undefined ? null : (d > 0) === v.goodUp;
  return <span className={`rc-delta ${good === null ? "" : good ? "up" : "down"}`}>{d > 0 ? "+" : "−"}{Math.abs(d).toFixed(v?.digits ?? 1)}</span>;
}
const pct = (x: number) => `${Math.round(x * 100)} %`;
function Basis({ b, share }: { b: keyof typeof BASIS; share?: number }) {
  return (
    <span className={`rc-basis ${b}`} title={b === "model" ? "Share of simulated runs (incentive model), not a forecast" : b === "empirical" ? "Base rate or fact with a source" : "Assumption to verify"}>
      {share !== undefined ? `${pct(share)} of runs · ` : ""}
      {BASIS[b]}
    </span>
  );
}

// ---------------- Decision tree ----------------
export function TreePanel(props: {
  sc: Scenario;
  tree: Tree;
  selected: string;
  onSelect: (id: string) => void;
  onChange: (id: string) => void;
  compareSel: string[];
  onToggleCompare: (id: string) => void;
}) {
  const { sc, tree, selected } = props;
  const onPath = new Set(pathTo(tree, selected).map((n) => n.id));
  const render = (id: string, depth: number): ReactElement => {
    const n = tree.nodes[id];
    const d = n.decisionId ? sc.decisions.find((x) => x.id === n.decisionId) : null;
    return (
      <div key={id} className="rc-tnode-wrap">
        <div className={`rc-tnode ${id === selected ? "sel" : ""} ${onPath.has(id) ? "path" : ""} k-${n.kind}`} style={{ paddingLeft: 8 + depth * 14 }} onClick={() => props.onSelect(id)}>
          <span className="rc-dot" />
          <span className="rc-tlabel">
            <span className="rc-q">{n.kind === "root" ? "Start" : quarterLabel(sc, n.state.quarter)}</span>
            {n.kind === "root" ? quarterLabel(sc, 0) : n.kind === "stress" ? n.label.replace(/^Stress test · /, "Stress: ") : d ? d.title : "Continue (no new decision)"}
          </span>
          {d && <span className={`rc-cat c-${d.category}`}>{CATEGORY[d.category]}</span>}
        </div>
        {id === selected && n.kind !== "root" && (
          <div className="rc-tactions" style={{ paddingLeft: 22 + depth * 14 }}>
            <button className="rc-link" onClick={() => props.onChange(id)}>Change this decision</button>
            <button className={`rc-link ${props.compareSel.includes(id) ? "on" : ""}`} onClick={() => props.onToggleCompare(id)}>{props.compareSel.includes(id) ? "Selected for compare" : "Compare"}</button>
          </div>
        )}
        {n.children.map((c) => render(c, depth + 1))}
      </div>
    );
  };
  return (
    <aside className="rc-col rc-tree">
      <div className="rc-h">Decision tree</div>
      <p className="rc-help">Every node is the situation after a decision. Change an earlier decision to explore another path; later decisions are replayed.</p>
      {render(tree.rootId, 0)}
    </aside>
  );
}

// ---------------- Situation ----------------
export function Situation({ sc, tree, node }: { sc: Scenario; tree: Tree; node: TreeNode }) {
  const parent = node.parentId ? tree.nodes[node.parentId] : null;
  const v = node.state.v;
  const pv = parent?.state.v ?? v;
  const def = (id: string) => sc.vars.find((x) => x.id === id);
  const card = (title: string, g: VarDef["group"]) => (
    <div className="rc-card">
      <div className="rc-card-h">{title}</div>
      {sc.vars.filter((x) => x.group === g && x.show !== false).map((d) => (
        <div key={d.id} className="rc-bar" title={d.hint ?? d.label}>
          <span className="rc-bar-l">{d.label}</span>
          {d.max === 100 || g !== "market" ? <span className="rc-bar-t"><span className="rc-bar-f" style={{ width: `${Math.max(0, Math.min(100, ((v[d.id] ?? 0) / (d.max ?? 100)) * 100))}%` }} /></span> : <span className="rc-bar-t ghost" />}
          <span className="rc-bar-v">{fmt(d, v[d.id] ?? 0)}</span>
          <Delta v={d} d={(v[d.id] ?? 0) - (pv[d.id] ?? 0)} />
        </div>
      ))}
    </div>
  );
  const qLog = node.state.log.filter((e) => e.quarter === node.state.quarter);
  const spread = node.result?.spread ?? {};
  return (
    <main className="rc-col rc-sit">
      <div className="rc-h">{node.kind === "root" ? "Starting point" : `Situation after ${quarterLabel(sc, node.state.quarter)}`}</div>
      <h1 className="rc-headline">{node.result?.headline ?? sc.question}</h1>
      {node.notes.map((t) => <p key={t} className="rc-note">{t}</p>)}

      <section className="rc-nums">
        {sc.headline.map((id) => {
          const d = def(id)!;
          const sp = spread[id];
          return (
            <div key={id} className="rc-num">
              <div className="rc-num-l">{d.label}</div>
              <div className="rc-num-v">{fmt(d, v[id] ?? 0)} <Delta v={d} d={(v[id] ?? 0) - (pv[id] ?? 0)} /></div>
              {sp && sp.p90 - sp.p10 > Math.pow(10, -(d.digits ?? 1)) && <div className="rc-num-r" title="10th–90th percentile across simulated runs">runs {fmt(d, sp.p10)} … {fmt(d, sp.p90)}</div>}
            </div>
          );
        })}
      </section>

      <section className="rc-grid3">
        {card("Capabilities", "capabilities")}
        <div className="rc-stack">
          {card("Organisation", "organisation")}
          {card("Market", "market")}
        </div>
      </section>

      <section className="rc-grid2">
        {(["internal", "external"] as const).map((grp) => (
          <div key={grp} className="rc-card">
            <div className="rc-card-h">{grp === "internal" ? "Inside the company" : "Outside the company"}</div>
            {sc.actors.filter((a) => a.group === grp).map((a) => {
              const st = node.state.actors[a.id];
              const did = qLog.filter((e) => e.actorId === a.id);
              const du = st?.active ? utility(node.state, a.id) - st.u0 : 0;
              const pressured = st?.active && targetGap(node.state, a) > a.threshold;
              return (
                <div key={a.id} className={`rc-actor ${st?.active ? "" : "off"}`}>
                  <div className="rc-actor-top">
                    <span className="rc-actor-n">{a.name}</span>
                    <span className={`rc-stance ${!st?.active ? "" : pressured ? "bad" : du > 0.5 ? "good" : du < -0.5 ? "bad" : ""}`}>
                      {!st?.active ? "not in the game" : pressured ? "under pressure" : du > 0.5 ? "better off" : du < -0.5 ? "worse off" : "steady"}
                    </span>
                  </div>
                  <div className="rc-actor-i">Rewarded on: {a.incentiveNote.toLowerCase()}</div>
                  {did.map((e) => <div key={e.refId} className="rc-actor-did">→ {e.text.replace(`${a.name}: `, "")}{e.likelihood !== undefined ? <span className="rc-mono"> ({pct(e.likelihood)} model choice)</span> : null}</div>)}
                </div>
              );
            })}
          </div>
        ))}
      </section>

      {node.state.tensions.length > 0 && (
        <section className="rc-card">
          <div className="rc-card-h">Internal tensions</div>
          {node.state.tensions.map((t) => {
            const a = sc.actors.find((x) => x.id === t.a)!;
            const b = sc.actors.find((x) => x.id === t.b)!;
            return (
              <div key={t.id} className="rc-tension">
                <span className="rc-sev"><span style={{ width: `${Math.min(100, (t.severity / 1.5) * 100)}%` }} /></span>
                <div>
                  <b>{a.name}</b> gains, <b>{b.name}</b> loses — on {t.vars.map((x) => def(x)?.label.toLowerCase() ?? x).join(", ")}. <span className="rc-muted">Since {quarterLabel(sc, t.since)} · from: {t.cause}. Costs alignment and decision speed every quarter until resolved.</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {qLog.length > 0 && (
        <section className="rc-card">
          <div className="rc-card-h">What happened this quarter (settled run)</div>
          <ol className="rc-log">
            {qLog.map((e, i) => (
              <li key={i} className={`k-${e.kind}`}>
                <span className="rc-log-k">{e.kind === "landed" ? "lands" : e.kind}</span>
                {e.text}
                {e.kind === "event" && e.basis && <Basis b={e.basis} />}
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}

// ---------------- Analyst: insights / threats / data ----------------
export function AnalystPanel({ sc, node, onPreview, onStress }: { sc: Scenario; node: TreeNode; onPreview: (id: string) => void; onStress: (key: string) => void }) {
  const [tab, setTab] = useState<"insights" | "threats" | "data">("insights");
  const r = node.result;
  const threats = (r?.occurrences ?? []).filter((o) => o.impactCash < -0.05 || o.impactCaps < -0.5).sort((a, b) => b.share * (Math.abs(b.impactCash) / 3 + Math.abs(b.impactCaps) / 5) - a.share * (Math.abs(a.impactCash) / 3 + Math.abs(a.impactCaps) / 5));
  const title = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  return (
    <section className="rc-analyst">
      <div className="rc-tabs">
        {(["insights", "threats", "data"] as const).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "insights" ? "Analyst" : t === "threats" ? `Threats${threats.length ? ` · ${threats.length}` : ""}` : "Data"}
          </button>
        ))}
      </div>
      {tab === "insights" && (
        <div>
          {!r?.findings.length && <p className="rc-muted">Nothing here needs leadership's attention beyond what the records already cover.</p>}
          {r?.findings.map((f: Finding) => (
            <article key={f.id} className={`rc-insight t-${f.type}`}>
              <div className="rc-insight-top"><span className="rc-type">{f.type === "blocked" ? "Not possible yet" : f.type}</span><Basis b={f.basis} share={f.share} /></div>
              <h3>{f.headline}</h3>
              <p>{f.why}</p>
              <p className="rc-records">Your records — {f.records}</p>
              {f.signal && <p className="rc-signal">Signal to watch: {f.signal}</p>}
              {f.addressedBy.length > 0 && (
                <div className="rc-addr">{f.type === "blocked" ? "Unlocked by" : "Could address it"}: {f.addressedBy.map((id) => <button key={id} className="rc-chip" onClick={() => onPreview(id)}>{title(id)}</button>)}</div>
              )}
            </article>
          ))}
        </div>
      )}
      {tab === "threats" && (
        <div>
          {!threats.length && <p className="rc-muted">No threat appears in at least 8 % of the simulated runs of this quarter.</p>}
          {threats.map((o: Occurrence) => (
            <div key={o.key} className="rc-threat">
              <div className="rc-insight-top"><b>{o.title}</b>{o.inSettled && <span className="rc-tag">happened</span>}</div>
              <div className="rc-mono rc-small"><Basis b={o.basis} share={o.share} /> · cash {o.impactCash >= 0 ? "+" : "−"}{Math.abs(o.impactCash).toFixed(2)} M€ · capabilities {o.impactCaps >= 0 ? "+" : "−"}{Math.abs(o.impactCaps).toFixed(1)} pts</div>
              <div className="rc-small rc-muted">{o.why}</div>
              {o.signal && <div className="rc-small rc-signal">Signal: {o.signal}</div>}
              {!o.inSettled && node.parentId && <button className="rc-link" onClick={() => onStress(o.key)}>Stress test: continue as if this happens</button>}
            </div>
          ))}
        </div>
      )}
      {tab === "data" && (
        <div className="rc-data">
          <p className="rc-muted rc-small">{sc.notice}</p>
          {(["public_fact", "synthetic_internal", "model_assumption"] as const).map((k) => (
            <div key={k}>
              <div className="rc-card-h">{k === "public_fact" ? "Public facts" : k === "synthetic_internal" ? "Leadership records (synthetic)" : "Model assumptions"}</div>
              {sc.evidence.filter((e) => e.kind === k).map((e) => (
                <div key={e.id} className="rc-ev">
                  <span>{e.label}</span>
                  <span className="rc-mono">{e.value}</span>
                  {e.source && <a href={e.source} target="_blank" rel="noreferrer">source{e.asOf ? ` · ${e.asOf}` : ""}</a>}
                </div>
              ))}
              {k === "synthetic_internal" && sc.records.map((rec) => (
                <div key={rec.id} className="rc-ev">
                  <span>{rec.title}</span>
                  <span className="rc-small">{rec.topics.map((t) => `${sc.topics[t.topic] ?? t.topic} (${t.depth.replace("_", " ")})`).join(" · ")}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------- Decision picker + preview ----------------
export function DecisionPanel(props: {
  sc: Scenario;
  node: TreeNode;
  options: OptionView[];
  preview: string | null;
  setPreview: (id: string | null) => void;
  onDecide: (id: string | null) => void;
  changing: TreeNode | null;
  replay: boolean;
  setReplay: (b: boolean) => void;
  laterTitles: string[];
  onCancelChange: () => void;
  busy: boolean;
}) {
  const { sc, node, options, preview } = props;
  const [cat, setCat] = useState<Category | "all">("all");
  const p = useMemo(() => (preview ? previewDecision(sc, node.state, preview) : null), [sc, node, preview]);
  const d = preview ? sc.decisions.find((x) => x.id === preview) : null;
  const shown = options.filter((o) => (cat === "all" || o.category === cat) && !o.blockedBy.includes("Already decided on this path"));
  shown.sort((a, b) => Number(b.suggested) - Number(a.suggested) || Number(b.feasible) - Number(a.feasible));
  const old = props.changing?.decisionId ? sc.decisions.find((x) => x.id === props.changing!.decisionId)?.title : null;
  return (
    <section className="rc-decide">
      <div className="rc-h">{props.changing ? `Change the decision of ${quarterLabel(sc, props.changing.state.quarter)}` : `Next decision · ${quarterLabel(sc, node.state.quarter + 1)}`}</div>
      {props.changing && (
        <div className="rc-change">
          <div>Instead of <b>{old ?? "continuing"}</b>, choose another decision from the same situation.</div>
          {props.laterTitles.length > 0 && (
            <label><input type="checkbox" checked={props.replay} onChange={(e) => props.setReplay(e.target.checked)} /> Replay the later decisions ({props.laterTitles.join(" → ")})</label>
          )}
          <button className="rc-link" onClick={props.onCancelChange}>Cancel</button>
        </div>
      )}
      {d && p ? (
        <div className="rc-preview">
          <div className="rc-insight-top"><span className={`rc-cat c-${d.category}`}>{CATEGORY[d.category]}</span><button className="rc-link" onClick={() => props.setPreview(null)}>Back to options</button></div>
          <h3>{d.title}</h3>
          <p>{d.summary}</p>
          {d.consequences && <ul className="rc-list">{d.consequences.map((c) => <li key={c}>{c}</li>)}</ul>}
          {p.affected.length > 0 && (
            <>
              <div className="rc-card-h">Who is affected (through their incentives)</div>
              {p.affected.map((a) => (
                <div key={a.actorId} className="rc-aff">
                  <span className={a.delta >= 0 ? "up" : "down"}>{a.delta >= 0 ? "▲" : "▼"}</span> <b>{a.name}</b> <span className="rc-muted">{a.via.length ? `via ${a.via.join(", ")}` : "enters the game"}</span>
                </div>
              ))}
            </>
          )}
          {p.lands.length > 0 && <p className="rc-small rc-muted">Lands later: {p.lands.map((l) => `${l.label} (+${l.delay} q)`).join(" · ")}</p>}
          {d.assumptions?.map((a) => <p key={a.text} className="rc-small"><Basis b={a.basis} /> {a.text}</p>)}
          {p.blockedBy.length > 0 ? (
            <p className="rc-blocked">Not possible now: {p.blockedBy.join("; ")}</p>
          ) : (
            <button className="rc-btn" disabled={props.busy} onClick={() => props.onDecide(d.id)}>{props.busy ? "Simulating…" : props.changing ? "Use this decision instead" : "Decide and simulate the quarter"}</button>
          )}
        </div>
      ) : (
        <>
          <div className="rc-cats">
            {(["all", ...Object.keys(CATEGORY)] as (Category | "all")[]).map((c) => (
              <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c === "all" ? "All" : CATEGORY[c]}</button>
            ))}
          </div>
          <div className="rc-opts">
            {shown.map((o) => (
              <button key={o.id} className={`rc-opt ${o.feasible ? "" : "blocked"} ${o.suggested ? "sugg" : ""}`} onClick={() => props.setPreview(o.id)}>
                <span className="rc-opt-top">{o.suggested && <span className="rc-star">Suggested</span>}<span className={`rc-cat c-${o.category}`}>{CATEGORY[o.category]}</span></span>
                <span className="rc-opt-t">{o.title}</span>
                <span className="rc-opt-s">{o.feasible ? o.reason ?? o.summary : o.blockedBy[0]}</span>
              </button>
            ))}
          </div>
          {!props.changing && (
            <button className="rc-btn ghost" disabled={props.busy} onClick={() => props.onDecide(null)}>{props.busy ? "Simulating…" : "Continue one quarter without a new decision"}</button>
          )}
          {props.changing && (
            <button className="rc-btn ghost" disabled={props.busy} onClick={() => props.onDecide(null)}>Continue without a decision instead</button>
          )}
        </>
      )}
    </section>
  );
}

// ---------------- Compare ----------------
export function ComparePanel({ sc, tree, a, b, onClose }: { sc: Scenario; tree: Tree; a: string; b: string; onClose: () => void }) {
  const c = compare(sc, tree, a, b);
  const label = (id: string) => {
    const n = tree.nodes[id];
    return `${quarterLabel(sc, n.state.quarter)} · ${n.decisionId ? sc.decisions.find((x) => x.id === n.decisionId)?.title : n.kind === "root" ? "Start" : "Continue"}`;
  };
  const groups = ["numbers", "capabilities", "organisation", "market"];
  return (
    <div className="rc-overlay" onClick={onClose}>
      <div className="rc-compare" onClick={(e) => e.stopPropagation()}>
        <div className="rc-insight-top"><div className="rc-h">Compare two paths</div><button className="rc-link" onClick={onClose}>Close</button></div>
        <div className="rc-cmp-head"><div /><div><b>A</b> {label(a)}</div><div><b>B</b> {label(b)}</div><div>B − A</div></div>
        <div className="rc-cmp-dec"><div className="rc-muted">Decisions</div><div>{c.decisions.a.join(" → ") || "—"}</div><div>{c.decisions.b.join(" → ") || "—"}</div><div /></div>
        {groups.map((g) => (
          <div key={g}>
            <div className="rc-card-h">{g}</div>
            {c.rows.filter((r) => r.group === g).map((r) => {
              const v = sc.vars.find((x) => x.id === r.id);
              return (
                <div key={r.id} className="rc-cmp-row">
                  <div>{r.label}</div>
                  <div className="rc-mono">{fmt(v, r.a)}</div>
                  <div className="rc-mono">{fmt(v, r.b)}</div>
                  <div className="rc-mono"><Delta v={v} d={r.b - r.a} /></div>
                </div>
              );
            })}
          </div>
        ))}
        <div className="rc-card-h">Internal tensions</div>
        <div className="rc-cmp-row"><div>Only on this path</div><div>{c.tensions.onlyA.join("; ") || "—"}</div><div>{c.tensions.onlyB.join("; ") || "—"}</div><div /></div>
        <div className="rc-cmp-row"><div>Commitments</div><div>{c.flags.onlyA.map((f) => f.replace(/_/g, " ")).join(", ") || "—"}</div><div>{c.flags.onlyB.map((f) => f.replace(/_/g, " ")).join(", ") || "—"}</div><div /></div>
      </div>
    </div>
  );
}
