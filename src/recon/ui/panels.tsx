// Panels of the desktop UI: decision tree, situation, analyst (insights / threats / data), decision picker, compare.
import { compare, quarterLabel, type Category, type Scenario, type Tree, type TreeNode, type VarDef } from "../engine";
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
export const pct = (x: number) => `${Math.round(x * 100)} %`;
export function Basis({ b, share }: { b: keyof typeof BASIS; share?: number }) {
  return (
    <span className={`rc-basis ${b}`} title={b === "model" ? "Share of simulated runs (incentive model), not a forecast" : b === "empirical" ? "Base rate or fact with a source" : "Assumption to verify"}>
      {share !== undefined ? `${pct(share)} of runs · ` : ""}
      {BASIS[b]}
    </span>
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

// ---------------- Supporting data (sources) ----------------
export function DataSources({ sc }: { sc: Scenario }) {
  return (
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
  );
}

// ---------------- Compare ----------------
export function ComparePanel({ sc, tree, a, b, onClose }: { sc: Scenario; tree: Tree; a: string; b: string; onClose: () => void }) {
  const c = compare(sc, tree, a, b);
  const label = (id: string) => {
    const n = tree.nodes[id];
    const ids = n.decisionIds ?? (n.decisionId ? [n.decisionId] : []);
    return `${quarterLabel(sc, n.state.quarter)} · ${ids.length ? ids.map((id) => sc.decisions.find((x) => x.id === id)?.title).join(" + ") : n.kind === "root" ? "Start" : "Continue"}`;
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
