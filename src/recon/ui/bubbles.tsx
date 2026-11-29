// Bubble UI: the playable decision tree (center), the Threats cloud (left), the AI analysis cloud + Ask AI (right),
// and the small popups for previewing a decision or picking from all options.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { idsOf, MAX_PACKAGE, MIN_SHARE, packagePlan, pathTo, previewDecision, type Category, type OptionView, type Scenario, type Tree, type TreeNode } from "../engine";
import { checkAll } from "../engine/state";
import { answer, blindSpots, PRESETS } from "./ask";
import { matchDecisions } from "./freeText";
import { Basis, CATEGORY, fmt } from "./panels";

const GAP = { cat: 150, util: 150, opt: 170, node: 175 }; // horizontal distance from the parent
const ROW = 118; // vertical slot per leaf
const PAD = 90;
const CATS = Object.keys(CATEGORY) as Category[];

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

const cut = (t: string, n = 30) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

function shortTitle(sc: Scenario, n: TreeNode): string {
  if (n.kind === "root") return "Start";
  if (n.kind === "continue") return "Continue";
  if (n.kind === "stress") return n.label.replace(/^Stress test · /, "Stress: ");
  const ids = idsOf(n);
  const t = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  return ids.length > 1 ? ids.map((id) => cut(t(id), 22)).join(" + ") : t(ids[0] ?? "");
}

/** Category of a tree node: the category of its (first) decision. */
const catOf = (sc: Scenario, n: TreeNode): Category | null => sc.decisions.find((d) => d.id === n.decisionId)?.category ?? null;

/**
 * Mutually exclusive decisions, derived from the data: one excludes a flag the other sets, or the two set
 * opposite values of the same flag.
 */
export function exclusivePairs(sc: Scenario): Map<string, string[]> {
  const sets = (id: string) => sc.decisions.find((d) => d.id === id)!.effects.filter((e) => e.path.startsWith("flag:") && typeof e.value === "boolean").map((e) => [e.path.slice(5), e.value] as const);
  const out = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    if (a === b) return;
    out.set(a, [...new Set([...(out.get(a) ?? []), b])]);
    out.set(b, [...new Set([...(out.get(b) ?? []), a])]);
  };
  for (const a of sc.decisions) {
    for (const b of sc.decisions) {
      if (a.id >= b.id) continue;
      const sa = sets(a.id);
      const sb = sets(b.id);
      const excl = (x: typeof a, sy: typeof sa) => (x.excludes ?? []).some((f) => sy.some(([g, v]) => g === f && v === true));
      const opposite = sa.some(([f, v]) => sb.some(([g, w]) => f === g && v !== w));
      if (excl(a, sb) || excl(b, sa) || opposite) add(a.id, b.id);
    }
  }
  return out;
}

export interface CatInfo { cat: Category; options: OptionView[]; feasible: number; suggested: number; blocker?: string }

/** What each category offers at a node: open options, how many are possible now and suggested, the main blocker. */
export function categoryInfo(node: TreeNode): CatInfo[] {
  const opts = (node.result?.options ?? []).filter((o) => !o.blockedBy.includes("Already decided on this path"));
  return CATS.map((cat) => {
    const os = opts.filter((o) => o.category === cat).sort((a, b) => Number(b.suggested) - Number(a.suggested) || Number(b.feasible) - Number(a.feasible));
    const reasons = os.filter((o) => !o.feasible).map((o) => o.blockedBy[0]);
    const blocker = reasons.sort((a, b) => reasons.filter((x) => x === b).length - reasons.filter((x) => x === a).length)[0];
    return { cat, options: os, feasible: os.filter((o) => o.feasible).length, suggested: os.filter((o) => o.suggested && o.feasible).length, blocker };
  });
}

type Item =
  | { id: string; kind: "node" }
  | { id: string; kind: "cat"; at: string; info: CatInfo }
  | { id: string; kind: "opt"; at: string; opt: OptionView }
  | { id: string; kind: "more" | "own" | "cont"; at: string };

export function BubbleTree(props: {
  sc: Scenario;
  tree: Tree;
  active: string;
  openCat: Category | null;
  onOpenCat: (nodeId: string, cat: Category | null) => void;
  onSelect: (id: string) => void;
  onPreview: (id: string) => void;
  onMore: (at: string) => void;
  onOwn: (at: string) => void;
  onContinue: (at: string) => void;
  pkg: string[];
  onAdd: (id: string) => void;
  /** Possible as the next step of the current package (feasible after the package's earlier decisions). */
  canAdd: (id: string) => boolean;
  compareSel: string[];
  busy: boolean;
}) {
  const { sc, tree, active, openCat } = props;
  const excl = useMemo(() => exclusivePairs(sc), [sc]);
  // Every decision point keeps its six category bubbles: taken decisions hang under their category, the rest float as ghosts.
  const { pos, items, parent, W, H } = useMemo(() => {
    const items: Record<string, Item> = {};
    const parent: Record<string, string> = {};
    const catKids: Record<string, string[]> = {};
    const kids = (id: string): string[] => {
      const n = tree.nodes[id];
      if (!n.children.length && id !== active) return [];
      const out: string[] = [];
      const info = categoryInfo(n);
      const cont = n.children.find((c) => tree.nodes[c].kind === "continue");
      for (const ci of info) {
        const cid = `c:${id}:${ci.cat}`;
        items[cid] = { id: cid, kind: "cat", at: id, info: ci };
        const real = n.children.filter((c) => c !== cont && catOf(sc, tree.nodes[c]) === ci.cat);
        const ch = [...real];
        if (id === active && openCat === ci.cat) {
          for (const o of ci.options) {
            if (real.some((c) => idsOf(tree.nodes[c]).length === 1 && tree.nodes[c].decisionId === o.id && tree.nodes[c].kind === "decision")) continue;
            const oid = `o:${id}:${o.id}`;
            items[oid] = { id: oid, kind: "opt", at: id, opt: o };
            ch.push(oid);
          }
        }
        ch.forEach((c) => (parent[c] = cid));
        catKids[cid] = ch;
        out.push(cid);
      }
      for (const k of ["own", "more", "cont"] as const) {
        if (k === "cont" && cont) { out.push(cont); continue; }
        const vid = `${k}:${id}`;
        items[vid] = { id: vid, kind: k, at: id };
        out.push(vid);
      }
      out.forEach((c) => (parent[c] = id));
      return out;
    };
    const pos: Record<string, Pos> = {};
    let slot = 0;
    let maxX = 0;
    const gap = (it: Item) => (it.kind === "cat" ? GAP.cat : it.kind === "opt" ? GAP.opt : it.kind === "node" ? GAP.node : GAP.util);
    const walk = (id: string, x: number): number => {
      if (!items[id]) items[id] = { id, kind: "node" };
      const it = items[id];
      maxX = Math.max(maxX, x);
      const ch = it.kind === "node" ? kids(id) : it.kind === "cat" ? catKids[id] : [];
      let y: number;
      if (!ch.length) {
        y = slot;
        const atActive = it.kind !== "node" && it.at === active;
        slot += it.kind === "node" ? ROW * 0.9 : it.kind === "opt" ? ROW * 0.78 : atActive ? ROW * 0.72 : ROW * 0.46;
      } else {
        const ys = ch.map((c) => {
          if (!items[c]) items[c] = { id: c, kind: "node" };
          return walk(c, x + gap(items[c]));
        });
        y = (ys[0] + ys[ys.length - 1]) / 2;
      }
      pos[id] = { x: PAD + x, y: PAD + y };
      return y;
    };
    walk(tree.rootId, 0);
    return { pos, items, parent, W: PAD * 2 + maxX + 160, H: PAD * 2 + Math.max(ROW, slot) };
  }, [tree, active, openCat, sc]);
  const onPath = new Set(pathTo(tree, active).map((n) => n.id));
  const catOnPath = (id: string) => Object.entries(parent).some(([c, p]) => p === id && onPath.has(c));
  const [hover, setHover] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const A = pos[active];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, A.x - el.clientWidth / 2 + GAP.cat), top: Math.max(0, A.y - el.clientHeight / 2), behavior: "smooth" });
  }, [active, A.x, A.y]);

  const link = (p: Pos, q: Pos) => `M${p.x},${p.y} C${(p.x + q.x) / 2},${p.y} ${(p.x + q.x) / 2},${q.y} ${q.x},${q.y}`;
  const hn = hover && tree.nodes[hover] ? tree.nodes[hover] : null;
  const all = Object.values(items);
  const linkClass = (it: Item) => {
    if (it.kind === "node") return onPath.has(it.id) ? "on" : "";
    if (it.kind === "cat") return catOnPath(it.id) ? "on" : it.at === active ? "next" : "ghost";
    return it.at === active ? "next" : "ghost";
  };
  return (
    <div className="bt-wrap" ref={box}>
      <div className="bt-canvas" style={{ width: W, height: H }}>
        <svg className="bt-links" width={W} height={H}>
          {all.filter((it) => parent[it.id] && pos[it.id]).map((it) => (
            <path key={it.id} d={link(pos[parent[it.id]], pos[it.id])} className={linkClass(it)} />
          ))}
        </svg>
        {all.map((it, i) => {
          const p = pos[it.id];
          if (!p) return null;
          if (it.kind === "node") {
            const n = tree.nodes[it.id];
            const cat = catOf(sc, n);
            const cls = n.id === active ? "active" : onPath.has(n.id) ? "path" : "explored";
            const tens = n.state.tensions.length;
            const isPkg = idsOf(n).length > 1;
            return (
              <button
                key={it.id}
                className={`bt-bubble ${cls} k-${n.kind} ${cat ? `c-${cat}` : ""} ${isPkg ? "pkg" : ""} ${props.compareSel.includes(n.id) ? "cmp" : ""}`}
                style={{ left: p.x, top: p.y, animationDelay: `${(i % 7) * -0.9}s` }}
                onClick={() => props.onSelect(n.id)}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover(null)}
              >
                {isPkg && <span className="bt-q">Package · {idsOf(n).length}</span>}
                <span className="bt-t">{shortTitle(sc, n)}</span>
                {tens > 0 && <span className="bt-badge" title="Internal tension">{tens}</span>}
              </button>
            );
          }
          if (it.kind === "cat") {
            const { info } = it;
            const here = it.at === active;
            const mode = catOnPath(it.id) ? "path cat-path" : here ? "next" : "ghost";
            const open = here && openCat === info.cat;
            return (
              <button
                key={it.id}
                className={`bt-bubble cat ${mode} c-${info.cat} ${open ? "open" : ""} ${info.feasible || (here && props.pkg.length && info.options.some((o) => props.canAdd(o.id))) ? "" : "dim"}`}
                style={{ left: p.x, top: p.y, animationDelay: `${(i % 5) * -1.1}s` }}
                onClick={() => props.onOpenCat(it.at, open ? null : info.cat)}
                title={info.feasible ? `${info.feasible} option(s) possible now` : info.blocker ? `Not possible yet: ${info.blocker}` : "Nothing left in this category"}
              >
                {here && info.suggested > 0 && <span className="bt-star">★ {info.suggested} suggested</span>}
                <span className="bt-t">{CATEGORY[info.cat]}</span>
                {here && <span className="bt-n">{info.feasible ? `${info.feasible} possible` : props.pkg.length && info.options.some((o) => props.canAdd(o.id)) ? "after package" : "not yet"}</span>}
              </button>
            );
          }
          if (it.kind === "opt") {
            const o = it.opt;
            const rivals = (excl.get(o.id) ?? []).filter((x) => it.opt.category && items[`o:${it.at}:${x}`]);
            const inPkg = props.pkg.includes(o.id);
            const ok = o.feasible || inPkg || (props.pkg.length > 0 && props.canAdd(o.id));
            return (
              <div key={it.id} className="bt-optwrap" style={{ left: p.x, top: p.y }}>
                <button
                  className={`bt-bubble opt c-${o.category} ${ok ? "" : "dim"} ${inPkg ? "inpkg" : ""}`}
                  style={{ animationDelay: `${(i % 5) * -1.3}s` }}
                  onClick={() => props.onPreview(o.id)}
                  title={o.feasible ? o.reason ?? o.summary : ok ? "Possible after the earlier decisions in your package" : `Not possible yet: ${o.blockedBy[0]}`}
                >
                  {o.suggested && o.feasible && <span className="bt-q">Suggested</span>}
                  <span className="bt-t">{o.title}</span>
                  {rivals.length > 0 && <span className="bt-excl" title={`Choose one: ${[o.title, ...rivals.map((r) => sc.decisions.find((d) => d.id === r)!.title)].join(" or ")}`}>⇄ choose one</span>}
                </button>
                {ok && (
                  <button className={`bt-add ${inPkg ? "on" : ""}`} disabled={!inPkg && props.pkg.length >= MAX_PACKAGE} onClick={() => props.onAdd(o.id)} title={inPkg ? "In the package (click to remove)" : props.pkg.length >= MAX_PACKAGE ? `A package holds up to ${MAX_PACKAGE} decisions` : "Add to this quarter's package"}>
                    {inPkg ? "✓" : "+"}
                  </button>
                )}
              </div>
            );
          }
          const here = it.at === active;
          if (it.kind === "own")
            return (
              <button key={it.id} className={`bt-bubble ${here ? "next" : "ghost"} own`} style={{ left: p.x, top: p.y }} onClick={() => props.onOwn(it.at)}>
                <span className="bt-t">Write your own…</span>
              </button>
            );
          return it.kind === "more" ? (
            <button key={it.id} className={`bt-bubble ${here ? "next" : "ghost"} more`} style={{ left: p.x, top: p.y }} onClick={() => props.onMore(it.at)}>
              <span className="bt-t">All options…</span>
            </button>
          ) : (
            <button key={it.id} className={`bt-bubble ${here ? "next" : "ghost"} cont`} style={{ left: p.x, top: p.y }} onClick={() => props.onContinue(it.at)} disabled={props.busy}>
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
            {hn.notes.map((x) => <p key={x} className="bt-why">{x}</p>)}
            {hn.result?.findings[0] && <p className="bt-why">Why it matters: {hn.result.findings[0].headline}</p>}
            <p className="bt-hint">{hn.id === active ? "Open a category on the right to see its moves" : "Click to continue from here"}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** This quarter's package: decisions in order, the load against capacity, and the play button. */
export function PackageTray({ sc, node, pkg, busy, onRemove, onClear, onPlay }: { sc: Scenario; node: TreeNode; pkg: string[]; busy: boolean; onRemove: (id: string) => void; onClear: () => void; onPlay: () => void }) {
  const plan = useMemo(() => packagePlan(sc, node.state, pkg), [sc, node, pkg]);
  if (!pkg.length) return null;
  const t = (id: string) => sc.decisions.find((d) => d.id === id)?.title ?? id;
  const skipped = new Map(plan.skipped.map((x) => [x.id, x.why]));
  return (
    <div className={`pkg-tray ${plan.excess > 0 ? "over" : ""}`}>
      <div className="pkg-h"><b>This quarter's package</b><span className="rc-small rc-muted">applied in this order · up to {MAX_PACKAGE}</span><span className="rc-grow" /><button className="rc-link" onClick={onClear}>Clear</button></div>
      <ol className="pkg-list">
        {pkg.map((id) => (
          <li key={id} className={skipped.has(id) ? "skip" : ""}>
            <span>{t(id)}</span>
            {skipped.has(id) && <span className="rc-small pkg-why">Not possible in this order: {skipped.get(id)}</span>}
            <button className="rc-link" onClick={() => onRemove(id)} title="Remove">×</button>
          </li>
        ))}
      </ol>
      {Number.isFinite(plan.capacity) && (
        <div className="pkg-load">
          <div className="pkg-meter"><span style={{ width: `${Math.min(100, (plan.load / Math.max(0.1, plan.capacity)) * 100)}%` }} /></div>
          <span className="rc-small">Execution load {plan.load} of {plan.capacity.toFixed(1)} available</span>
        </div>
      )}
      {plan.excess > 0 && <p className="rc-small pkg-warn">Too many initiatives at once: execution capacity will be used up and projects are more likely to slip. Allowed, but not free.</p>}
      <button className="rc-btn" disabled={busy || !plan.ok.length} onClick={onPlay}>{busy ? "Simulating…" : plan.ok.length > 1 ? `Play the quarter with ${plan.ok.length} decisions` : "Play the quarter"}</button>
    </div>
  );
}

// ---------------- Left: threats cloud ----------------
const hurts = (o: { impactCash: number; impactCaps: number }) => o.impactCash < -0.05 || o.impactCaps < -0.5;
const weight = (o: { share: number; impactCash: number; impactCaps: number }) => o.share * (Math.abs(o.impactCash) / 3 + Math.abs(o.impactCaps) / 5);

/** Threats in three sections: likely (≥ MIN_SHARE of runs), possible (rarer), and wild cards (rare, high impact, assumptions). */
export function ThreatsCloud({ sc, node, onStress }: { sc: Scenario; node: TreeNode; onStress: (key: string) => void }) {
  const [open, setOpen] = useState(true);
  const [allWild, setAllWild] = useState(false);
  const occ = node.result?.occurrences ?? [];
  const likely = occ.filter((o) => !o.wildcard && !o.minor && hurts(o)).sort((a, b) => weight(b) - weight(a));
  const possible = occ.filter((o) => !o.wildcard && o.minor && hurts(o)).sort((a, b) => weight(b) - weight(a)).slice(0, 5);
  const wild = sc.events
    .filter((e) => e.wildcard && checkAll(node.state, e.when))
    .map((e) => ({ e, o: occ.find((x) => x.key === `event:${e.id}`) }))
    .sort((a, b) => Number(Boolean(b.o?.inSettled)) - Number(Boolean(a.o?.inSettled)) || b.e.rate - a.e.rate);
  const shownWild = allWild ? wild : wild.slice(0, 4);
  const stress = (key: string, inSettled?: boolean) => !inSettled && node.parentId && <button className="rc-link" onClick={() => onStress(key)}>What if it happens?</button>;
  return (
    <aside className={`cloud threats ${open ? "open" : ""}`}>
      <button className="cloud-head" onClick={() => setOpen(!open)}>
        <span className="cloud-orb red">{likely.length}</span>
        <span><b>Threats</b><br /><span className="rc-muted rc-small">{open ? `${likely.length} likely · ${possible.length} possible · ${wild.length} wild cards` : "click to open"}</span></span>
      </button>
      {open && (
        <div className="cloud-body">
          <div className="th-sec">Likely <span className="rc-muted">in ≥ {Math.round(MIN_SHARE * 100)} % of runs</span></div>
          {!likely.length && <p className="rc-muted rc-small">{node.parentId ? "No threat reaches this share of the simulated runs here." : "Make a first move to simulate reactions."}</p>}
          {likely.map((o) => (
            <div key={o.key} className="th-item" style={{ ["--s" as string]: `${Math.round(o.share * 100)}%` }}>
              <div className="th-bar" />
              <b>{o.title}</b>
              <div className="rc-small"><Basis b={o.basis} share={o.share} />{o.inSettled && <span className="rc-tag"> happened</span>}</div>
              {o.signal && <div className="rc-small rc-signal">Watch: {o.signal}</div>}
              {stress(o.key, o.inSettled)}
            </div>
          ))}
          <div className="th-sec">Possible <span className="rc-muted">rarer in the runs</span></div>
          {!possible.length && <p className="rc-muted rc-small">Nothing rarer with a material downside.</p>}
          {possible.map((o) => (
            <div key={o.key} className="th-item minor">
              <b>{o.title}</b>
              <div className="rc-small"><Basis b={o.basis} share={o.share} />{o.inSettled && <span className="rc-tag"> happened</span>}</div>
              {stress(o.key, o.inSettled)}
            </div>
          ))}
          <div className="th-sec">Wild cards <span className="rc-muted">rare, high impact · assumptions</span></div>
          {shownWild.map(({ e, o }) => (
            <div key={e.id} className="th-item wild">
              <b>{e.title}</b>
              <div className="rc-small"><span className="rc-basis assumption" title="Assumed rate, not data">≈ {Math.round(e.rate * 100)} % / quarter · Assumption</span>{o?.inSettled && <span className="rc-tag"> happened</span>}</div>
              {e.why && <div className="rc-small rc-muted">Why it could happen: {e.why}.</div>}
              {e.signal && <div className="rc-small rc-signal">Watch: {e.signal}</div>}
              {stress(`event:${e.id}`, o?.inSettled)}
            </div>
          ))}
          {wild.length > 4 && <button className="rc-link" onClick={() => setAllWild(!allWild)}>{allWild ? "Show fewer" : `Show all ${wild.length} wild cards`}</button>}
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
export function AnalysisCloud({ sc, node, onPreview, onPackage }: { sc: Scenario; node: TreeNode; onPreview: (id: string) => void; onPackage: (ids: string[]) => void }) {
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
            <div className="rc-insight-top"><span className="rc-type">{f.type === "blocked" ? "not possible yet" : f.wildcard ? "wild card" : f.type}</span><Basis b={f.basis} share={f.share} /></div>
            <b>{f.headline}</b>
            <p className="rc-small">{f.why.split(". ")[0]}.</p>
            <p className="ai-rec">{f.coverage <= 0.1 ? "Blind spot? Your records treat part of this as safe" : f.coverage <= 0.3 ? "Blind spot? Not in your records" : f.coverage < 0.8 ? "Only mentioned in your records" : "Already well discussed"} — {f.records}</p>
            {f.addressedBy.length > 0 && <div className="rc-addr">{f.addressedBy.map((id) => <button key={id} className="rc-chip" onClick={() => onPreview(id)}>{title(id)}</button>)}</div>}
            {f.package && <button className="rc-chip pkg-chip" onClick={() => onPackage(f.package!)} title="Both fit in one quarter">Try together: {f.package.map((id) => cut(title(id), 26)).join(" + ")}</button>}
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
export function DecisionPopup(props: { sc: Scenario; node: TreeNode; id: string; busy: boolean; changing: boolean; pkg: string[]; canAdd: (id: string) => boolean; onAdd: (id: string) => void; onDecide: (id: string) => void; onClose: () => void }) {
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
          <>
            <p className="rc-blocked">Not possible on its own now: {p.blockedBy.join("; ")}</p>
            {!props.changing && props.pkg.length > 0 && (props.pkg.includes(id) || props.canAdd(id)) && (
              <button className="rc-btn ghost" onClick={() => props.onAdd(id)}>{props.pkg.includes(id) ? "Remove from package" : "Add after the package's earlier decisions"}</button>
            )}
          </>
        ) : (
          <div className="pop-acts">
            <button className="rc-btn" disabled={props.busy} onClick={() => props.onDecide(id)}>{props.busy ? "Simulating…" : props.changing ? "Use this decision instead" : "Decide and play the quarter"}</button>
            {!props.changing && (
              <button className="rc-btn ghost" disabled={!props.pkg.includes(id) && props.pkg.length >= MAX_PACKAGE} onClick={() => props.onAdd(id)}>
                {props.pkg.includes(id) ? "Remove from package" : props.pkg.length ? `Add to package (${props.pkg.length}/${MAX_PACKAGE})` : "Add to package"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function OptionsPopup({ options, onPick, onClose, title, pkg, onAdd, canAdd }: { options: OptionView[]; onPick: (id: string) => void; onClose: () => void; title: string; pkg?: string[]; onAdd?: (id: string) => void; canAdd?: (id: string) => boolean }) {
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
            <div key={o.id} className="opt-cell">
              <button className={`opt-bubble c-${o.category} ${o.feasible ? "" : "blocked"} ${o.suggested ? "sugg" : ""}`} onClick={() => onPick(o.id)}>
                <span className="opt-t">{o.title}</span>
                <span className="opt-s">{o.feasible ? o.reason ?? o.summary : o.blockedBy[0]}</span>
              </button>
              {onAdd && pkg && (o.feasible || pkg.includes(o.id) || (pkg.length > 0 && canAdd?.(o.id))) && (
                <button className={`bt-add ${pkg.includes(o.id) ? "on" : ""}`} disabled={!pkg.includes(o.id) && pkg.length >= MAX_PACKAGE} onClick={() => onAdd(o.id)} title="Add to this quarter's package">{pkg.includes(o.id) ? "✓" : "+"}</button>
              )}
            </div>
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
