// The two symmetric side panels and the Data drawer of the cinematic UI
// (PROMPT_UI_CINEMATIC §5C Threats, §5D AI analysis, §5E Data, §2.5 + "Paneelien dynaamisuus": nothing pops in).
// Props are the contract used by App.tsx (Task 3). Panels are full-height columns; App gives them their grid cell.
import { AnimatePresence, MotionConfig, motion, type Transition, type Variants } from "framer-motion";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { Basis, Evidence } from "../engine/types";
import type { StageInsight, StageThreat, StageView, WorldView } from "../engine/stageTypes";
import { FRICTION_LABEL, STAKEHOLDER_LABEL, askLocal, type AskAnswer, type AskTopic } from "./askLocal";
import "./panels.css";

export interface PanelProps {
  view: StageView;
}

export interface DataDrawerProps extends PanelProps {
  open: boolean;
  onClose: () => void;
}

/* ───────────────────────────── motion ───────────────────────────── */

const SPRING: Transition = { type: "spring", stiffness: 230, damping: 28, mass: 0.9 };
const SPRING_SOFT: Transition = { type: "spring", stiffness: 170, damping: 26 };
const FADE_OUT: Transition = { duration: 0.25, ease: [0.4, 0, 1, 1] };

/** Old content fades out in 250 ms; the new rows then slide and fade in, 50 ms apart. */
const GROUP: Variants = {
  hidden: { opacity: 1 },
  show: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
  exit: { opacity: 0, transition: FADE_OUT },
};

const ROW: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: SPRING },
};

type TransformValues = { x?: string | number; y?: string | number };
const unit = (v: string | number | undefined) => (v === undefined ? "0px" : typeof v === "number" ? `${v}px` : v);

/** Spec: movement is `transform: translate3d`. At rest the transform is dropped so rows do not keep their own layer. */
function translate3d({ x, y }: TransformValues): string {
  if (!parseFloat(unit(x)) && !parseFloat(unit(y))) return "none";
  return `translate3d(${unit(x)}, ${unit(y)}, 0)`;
}

function Row({ as = "div", className, children }: { as?: "div" | "li" | "section" | "p" | "h3"; className?: string; children?: ReactNode }) {
  const Tag = motion[as];
  return (
    <Tag className={className} variants={ROW} transformTemplate={translate3d}>
      {children}
    </Tag>
  );
}

/* ───────────────────────────── small parts ───────────────────────────── */

/**
 * The stage listens on the window for ←/→ (turn the carousel) and Enter (take the front option).
 * Only two kinds of key press are kept from it: anything typed into a text field, and Enter/Space
 * that activates a button or link here. Everything else bubbles, so after opening a threat row or
 * sending a question the arrow keys still turn the carousel.
 */
function keepKeys(e: KeyboardEvent<HTMLElement>) {
  if (e.key === "Escape" || e.key === "Tab") return;
  const t = e.target as HTMLElement | null;
  if (!t?.closest) return;
  const typing = !!t.closest("input, textarea, select, [contenteditable='true']");
  const activating = (e.key === "Enter" || e.key === " ") && !!t.closest("button, a, [role='button']");
  if (typing || activating) e.stopPropagation();
}

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

const BASIS_LABEL: Record<Basis, string> = { model: "Model", empirical: "Empirical", assumption: "Assumption" };

const WV_KIND_LABEL: Record<WorldView["kind"], string> = {
  macro: "Macro",
  labour: "Labour market",
  regulatory: "Regulation",
  operating: "Operating environment",
};

function Tag({ tone, children }: { tone?: "alert" | "white" | "quiet"; children: ReactNode }) {
  return <span className={cls("cx-tag", tone && `cx-tag--${tone}`)}>{children}</span>;
}

function Chevron() {
  return (
    <svg className="cx-chev" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Likelihood as a thin bar: no figure, only length. */
function Likelihood({ share }: { share: number }) {
  const s = Math.max(0.04, Math.min(1, share));
  const word = share >= 0.5 ? "leading" : share >= 0.25 ? "in play" : "in the background";
  return (
    <span className="cx-like" role="img" aria-label={`Likelihood: ${word}`}>
      <motion.span className="cx-like-fill" initial={{ scaleX: 0 }} animate={{ scaleX: s }} transition={{ ...SPRING_SOFT, delay: 0.25 }} />
    </span>
  );
}

function PanelHead({ title, meta, metaKey }: { title: string; meta: string; metaKey: string }) {
  return (
    <header className="cx-panel-head">
      <h2 className="cx-panel-title">{title}</h2>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={metaKey + meta} className="cx-panel-meta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          {meta}
        </motion.span>
      </AnimatePresence>
    </header>
  );
}

/* ───────────────────────────── Threats (left) ───────────────────────────── */

function threatFlag(t: StageThreat): { label: string; critical: boolean } | null {
  const critical = t.severity >= 0.7 || t.kind === "blindspot";
  if (t.kind === "blindspot") return { label: "BLIND SPOT", critical };
  if (t.kind === "wildcard") return { label: "WILD CARD", critical };
  if (critical) return { label: "RISK", critical };
  if (t.kind === "tension") return { label: "TENSION", critical: false };
  return null;
}

/** "Labour market B: Tight retail talent" → ["Labour market B", "Tight retail talent"]. */
function splitWorldViewTitle(w: WorldView): [string, string] {
  const i = w.title.indexOf(": ");
  if (i > 0 && i < 40) return [w.title.slice(0, i), w.title.slice(i + 2)];
  return [WV_KIND_LABEL[w.kind] ?? "World view", w.title];
}

function ThreatRow({ t, views, open, hot, dim, onToggle }: { t: StageThreat; views: WorldView[]; open: boolean; hot: boolean; dim: boolean; onToggle: () => void }) {
  const id = useId();
  const flag = threatFlag(t);
  const hasWhy = t.why.trim().length > 0 && t.why.trim().toLowerCase() !== "not in records";
  return (
    <Row as="li" className={cls("cx-threat", open && "is-open", hot && "is-hot", dim && "is-dim")}>
      <button type="button" className="cx-threat-head" aria-expanded={open} aria-controls={id}
        onClick={(ev) => {
          // A pointer click must not leave focus here: Enter then belongs to the stage, not to this row.
          if (ev.detail > 0) ev.currentTarget.blur();
          onToggle();
        }}
      >
        <span className="cx-row-title">{t.title}</span>
        <Chevron />
        {hasWhy && <span className="cx-row-sub">{t.why}</span>}
        {(flag || t.stakeholder || t.frictions.length > 0) && (
          <span className="cx-tags">
            {flag && <Tag tone={flag.critical ? "alert" : undefined}>{flag.label}</Tag>}
            {t.stakeholder && <Tag>{STAKEHOLDER_LABEL[t.stakeholder]}</Tag>}
            {t.frictions.map((f) => (
              <Tag key={f} tone="quiet">
                {FRICTION_LABEL[f]}
              </Tag>
            ))}
          </span>
        )}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            className="cx-more"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1, transition: { height: SPRING, opacity: { duration: 0.35, delay: 0.08 } } }}
            exit={{ height: 0, opacity: 0, transition: { height: SPRING, opacity: { duration: 0.15 } } }}
          >
            <dl className="cx-more-in">
              <div>
                <dt>Signal to watch</dt>
                <dd>{t.signal ?? (t.kind === "blindspot" ? "Nothing in the leadership records covers this." : "No early signal identified yet.")}</dd>
              </div>
              <div>
                <dt>World views behind it</dt>
                <dd>{views.length ? views.map((w) => <span key={w.id} className="cx-more-wv">{w.title}</span>) : "Not tied to one world view."}</dd>
              </div>
              <div>
                <dt>Basis</dt>
                <dd>{BASIS_LABEL[t.basis] ?? t.basis}</dd>
              </div>
            </dl>
          </motion.div>
        )}
      </AnimatePresence>
    </Row>
  );
}

function ThreatsBody({ view }: PanelProps) {
  const { items, worldViews } = view.threats;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [hoverWv, setHoverWv] = useState<string | null>(null);

  const viewsOf = (t: StageThreat) => worldViews.filter((w) => t.worldViewIds.includes(w.id) || w.raises.includes(t.key));
  const raisedBy = (w: WorldView) => items.filter((t) => w.raises.includes(t.key) || t.worldViewIds.includes(w.id));

  const hovered = hoverWv ? worldViews.find((w) => w.id === hoverWv) : undefined;
  const hotThreats = new Set(hovered ? raisedBy(hovered).map((t) => t.key) : []);
  const openThreat = openKey ? items.find((t) => t.key === openKey) : undefined;
  const hotViews = new Set(openThreat ? viewsOf(openThreat).map((w) => w.id) : []);

  return (
    <motion.div className="cx-fill cx-split" variants={GROUP} initial="hidden" animate="show" exit="exit">
      <div className="cx-scroll cx-split-main">
      {items.length === 0 ? (
        <Row as="p" className="cx-empty">
          No active threats this quarter.
        </Row>
      ) : (
        <ul className="cx-list">
          {items.map((t) => (
            <ThreatRow
              key={t.key}
              t={t}
              views={viewsOf(t)}
              open={openKey === t.key}
              hot={hotThreats.has(t.key)}
              dim={hotThreats.size > 0 && !hotThreats.has(t.key)}
              onToggle={() => setOpenKey((k) => (k === t.key ? null : t.key))}
            />
          ))}
        </ul>
      )}
      </div>

      {/* World views: embedded in the panel, always in sight, never a choice (no buttons, no selection). */}
      <section className="cx-dock" aria-label="World views">
        <Row className="cx-rule" />
        <Row className="cx-dock-head">
          <h3 className="cx-heading">World views</h3>
          <span className="cx-dock-note">in the background</span>
        </Row>
        <div className="cx-scroll cx-dock-scroll">
        {worldViews.length === 0 ? (
          <Row as="p" className="cx-empty">
            No world view stands out yet.
          </Row>
        ) : (
          <ul className="cx-list">
            {worldViews.map((w) => {
              const [kind, title] = splitWorldViewTitle(w);
              const raised = raisedBy(w);
              return (
                <Row key={w.id} as="li" className={cls("cx-wv", hotViews.has(w.id) && "is-hot", hotViews.size > 0 && !hotViews.has(w.id) && "is-dim")}>
                  <div className="cx-wv-in" onPointerEnter={() => setHoverWv(w.id)} onPointerLeave={() => setHoverWv((k) => (k === w.id ? null : k))}>
                    <div className="cx-wv-top">
                      <span className="cx-wv-kind">{kind}</span>
                      <Likelihood share={w.share} />
                    </div>
                    <p className="cx-row-title">{title}</p>
                    <p className="cx-row-sub">{w.summary}</p>
                    {raised.length > 0 && (
                      <ul className="cx-raises" aria-label="Threats it raises">
                        {raised.map((t) => (
                          <li key={t.key} title={t.title}>
                            {t.title}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </Row>
              );
            })}
          </ul>
        )}
        </div>
      </section>
    </motion.div>
  );
}

/** Far-left full-height Threats column (threats, blind spots, stakeholder effects, embedded world views). */
export function ThreatsPanel({ view }: PanelProps) {
  return (
    <MotionConfig reducedMotion="user">
      <aside className="cx-panel cx-left" aria-label="Threats" onKeyDown={keepKeys}>
        <PanelHead title="Threats" meta={view.quarterLabel} metaKey={view.nodeId} />
        <div className="cx-panel-body">
          <AnimatePresence mode="wait">
            <ThreatsBody key={view.nodeId} view={view} />
          </AnimatePresence>
        </div>
      </aside>
    </MotionConfig>
  );
}

/* ───────────────────────────── AI analysis (right) ───────────────────────────── */

function InsightRow({ k }: { k: StageInsight }) {
  return (
    <Row as="li" className="cx-insight">
      {k.tag && (
        <span className="cx-tags">
          <Tag tone={k.tag === "OPPORTUNITY" ? "white" : "alert"}>{k.tag}</Tag>
        </span>
      )}
      <p className="cx-insight-text">{k.text}</p>
      {k.records && <p className="cx-records">{k.records}</p>}
    </Row>
  );
}

function AnalysisBody({ view }: PanelProps) {
  const a = view.analysis;
  const keep = a.keepInMind.slice(0, 3);
  return (
    <motion.div className="cx-fill cx-scroll" variants={GROUP} initial="hidden" animate="show" exit="exit">
      {a.headline && (
        <Row as="p" className="cx-headline">
          {a.headline}
        </Row>
      )}

      {a.notPossibleYet.length > 0 && (
        <section className="cx-section" aria-label="Not possible yet">
          <Row className="cx-rule" />
          <Row as="h3" className="cx-heading cx-heading--alert">
            NOT POSSIBLE YET
          </Row>
          <ul className="cx-list">
            {a.notPossibleYet.map((b) => (
              <Row key={b.title} as="li" className="cx-blocked">
                <p className="cx-row-title">{b.title}</p>
                <p className="cx-row-sub">{b.why}</p>
              </Row>
            ))}
          </ul>
        </section>
      )}

      <section className="cx-section" aria-label="Keep in mind now">
        <Row className="cx-rule" />
        <Row as="h3" className="cx-heading">
          Keep in mind now
        </Row>
        {keep.length === 0 ? (
          <Row as="p" className="cx-empty">
            Nothing pressing right now.
          </Row>
        ) : (
          <ul className="cx-list">
            {keep.map((k, i) => (
              <InsightRow key={i} k={k} />
            ))}
          </ul>
        )}
      </section>
    </motion.div>
  );
}

const TOPIC_LABEL: Record<AskTopic, string> = {
  decision: "From the options",
  blocked: "From what is blocked",
  threat: "From the threats",
  blindspot: "From the blind spots",
  worldview: "From the world views",
  stakeholder: "From the stakeholders",
  opportunity: "From the analysis",
  data: "About the figures",
  situation: "From the analysis",
  none: "",
};

interface Exchange {
  id: number;
  question: string;
  answer: AskAnswer | null;
}

/** Bottom of the AI analysis panel: the last three questions and the field. Answers are composed locally. */
function AskBox({ view }: PanelProps) {
  const [text, setText] = useState("");
  const [thread, setThread] = useState<Exchange[]>([]);
  const nextId = useRef(1);
  const timers = useRef<number[]>([]);
  const viewRef = useRef(view);
  viewRef.current = view;

  // A new step is a new situation: earlier answers no longer describe it, so they fade out with the old content.
  useEffect(() => {
    setThread([]);
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, [view.nodeId]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const question = text.trim().replace(/\s+/g, " ");
    if (!question) return;
    const id = nextId.current++;
    setText("");
    setThread((t) => [...t, { id, question, answer: null }].slice(-3));
    // The question settles first, then the answer fades in under it.
    timers.current.push(
      window.setTimeout(() => {
        const answer = askLocal(viewRef.current, question);
        setThread((t) => t.map((x) => (x.id === id ? { ...x, answer } : x)));
      }, 420),
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
  };

  return (
    <div className="cx-ask">
      {/* column-reverse keeps the newest exchange pinned to the field while heights animate */}
      <div className="cx-thread" aria-live="polite">
        <AnimatePresence initial={false}>
          {[...thread].reverse().map((x) => (
            <motion.div
              key={x.id}
              className="cx-qa"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1, transition: { height: SPRING, opacity: { duration: 0.35, delay: 0.05 } } }}
              exit={{ height: 0, opacity: 0, transition: { height: SPRING, opacity: { duration: 0.2 } } }}
            >
              <div className="cx-qa-in">
                <p className="cx-q">{x.question}</p>
                <AnimatePresence initial={false} mode="wait">
                  {x.answer ? (
                    <motion.div
                      key="a"
                      className="cx-a-wrap"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1, transition: { height: SPRING, opacity: { duration: 0.5, delay: 0.1 } } }}
                    >
                      <p className="cx-a">{x.answer.text}</p>
                      {TOPIC_LABEL[x.answer.topic] && <p className="cx-a-from">{TOPIC_LABEL[x.answer.topic]}</p>}
                    </motion.div>
                  ) : (
                    <motion.span key="w" className="cx-thinking" aria-label="Reading the situation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                      <i />
                      <i />
                      <i />
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <form className="cx-ask-form" onSubmit={submit}>
        <textarea
          className="cx-ask-input"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask a question about this situation..."
          aria-label="Ask a question about this situation"
          maxLength={240}
          spellCheck={false}
          autoComplete="off"
        />
        <button type="submit" className={cls("cx-send", text.trim() && "is-ready")} aria-label="Send question" disabled={!text.trim()} onClick={(ev) => { if (ev.detail > 0) ev.currentTarget.blur(); }}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 8h10.5M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
    </div>
  );
}

/** Far-right full-height AI analysis column with the "Ask a question about this situation..." field at the bottom. */
export function AnalysisPanel({ view }: PanelProps) {
  return (
    <MotionConfig reducedMotion="user">
      <aside className="cx-panel cx-right" aria-label="AI analysis" onKeyDown={keepKeys}>
        <PanelHead title="AI analysis" meta={view.company} metaKey="" />
        <div className="cx-panel-body">
          <AnimatePresence mode="wait">
            <AnalysisBody key={view.nodeId} view={view} />
          </AnimatePresence>
        </div>
        <AskBox view={view} />
      </aside>
    </MotionConfig>
  );
}

/* ───────────────────────────── Data drawer ───────────────────────────── */

const SOURCE_KIND: Record<Evidence["kind"], string> = {
  public_fact: "Public fact",
  synthetic_internal: "Internal record (synthetic)",
  model_assumption: "Model assumption",
};

function Direction({ d }: { d: -1 | 0 | 1 }) {
  const label = d > 0 ? "In favour" : d < 0 ? "Against" : "Neutral";
  return (
    <span className="cx-dir" role="img" aria-label={label} title={label}>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        {d === 0 ? (
          <path d="M3 7h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        ) : (
          <path d={d > 0 ? "M7 11.5v-9M3.5 6 7 2.5 10.5 6" : "M7 2.5v9M3.5 8 7 11.5 10.5 8"} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    </span>
  );
}

function BasisTag({ basis }: { basis: Basis }) {
  return <Tag>{BASIS_LABEL[basis] ?? basis}</Tag>;
}

function DataSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Row as="section" className="cx-dsec">
      <h3 className="cx-heading">{title}</h3>
      {children}
    </Row>
  );
}

function sourceLink(source: string | undefined): { href?: string; text: string } | null {
  if (!source) return null;
  if (!/^https?:\/\//i.test(source)) return { text: source };
  try {
    return { href: source, text: new URL(source).hostname.replace(/^www\./, "") };
  } catch {
    return { text: source };
  }
}

function DrawerBody({ view }: PanelProps) {
  const d = view.data;
  const nothing = !view.decisions.length && !d.assumptions.length && !d.stakeholderEffects.length && !d.reasoning.length && !d.numbers.length && !d.sources.length;
  const decisionTitle = (id: string | undefined) => (id ? view.decisions.find((x) => x.id === id)?.title : undefined);
  return (
    <motion.div className="cx-drawer-scroll" variants={GROUP} initial="hidden" animate="show" exit="exit">
      {nothing ? (
        <Row as="p" className="cx-empty">
          No background data for this step yet.
        </Row>
      ) : (
        <div className={cls("cx-drawer-grid", view.decisions.length === 0 && "cx-drawer-grid--two")}>
          <div className="cx-dcol cx-dcol--a">
            {view.decisions.length > 0 && (
              <DataSection title="Options and how likely each lands as intended">
                <ul className="cx-list">
                  {view.decisions.map((o) => (
                    <li key={o.id} className="cx-opt">
                      <p className="cx-opt-title">{o.title}</p>
                      <div className="cx-opt-meter">
                        <span className="cx-meter" aria-hidden="true">
                          <motion.span className="cx-meter-fill" initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0, Math.min(1, o.realisation)) }} transition={{ ...SPRING_SOFT, delay: 0.3 }} />
                        </span>
                        <span className="cx-num">{Math.round(o.realisation * 100)}%</span>
                        <BasisTag basis={o.basis} />
                      </div>
                      {o.frictions.length > 0 && <p className="cx-opt-fr">Runs into {o.frictions.map((f) => FRICTION_LABEL[f]).join(", ")}</p>}
                    </li>
                  ))}
                </ul>
              </DataSection>
            )}
          </div>
          <div className="cx-dcol cx-dcol--b">
            {d.numbers.length > 0 && (
              <DataSection title="Headline numbers">
                <ul className="cx-list">
                  {d.numbers.map((n) => (
                    <li key={n.label} className="cx-figure">
                      <span className="cx-figure-label">{n.label}</span>
                      <span className="cx-figure-value cx-num">{n.value}</span>
                      <span className="cx-figure-range">
                        {n.p10 !== undefined && n.p90 !== undefined ? (
                          <>
                            p10–p90 <span className="cx-num">{n.p10} – {n.p90}</span>
                          </>
                        ) : (
                          "No spread across runs"
                        )}
                      </span>
                      <BasisTag basis={n.basis} />
                    </li>
                  ))}
                </ul>
              </DataSection>
            )}
            {d.reasoning.length > 0 && (
              <DataSection title="Reasoning chain">
                <ol className="cx-chain">
                  {d.reasoning.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ol>
              </DataSection>
            )}
          </div>
          <div className="cx-dcol cx-dcol--c">
            {d.stakeholderEffects.length > 0 && (
              <DataSection title="Stakeholder effects">
                <ul className="cx-list">
                  {d.stakeholderEffects.map((s, i) => (
                    <li key={i} className="cx-effect">
                      <Direction d={s.direction} />
                      <div>
                        <p className="cx-effect-who">
                          {s.who} <span className="cx-effect-group">{STAKEHOLDER_LABEL[s.stakeholder]}</span>
                        </p>
                        <p className="cx-effect-what">{s.effect}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </DataSection>
            )}
            {d.assumptions.length > 0 && (
              <DataSection title="Assumptions">
                <ul className="cx-list">
                  {d.assumptions.map((a, i) => (
                    <li key={i} className="cx-assume">
                      <div>
                        <p className="cx-assume-text">{a.text}</p>
                        {decisionTitle(a.decisionId) && <p className="cx-assume-for">Behind: {decisionTitle(a.decisionId)}</p>}
                      </div>
                      <BasisTag basis={a.basis} />
                    </li>
                  ))}
                </ul>
              </DataSection>
            )}
            {d.sources.length > 0 && (
              <DataSection title="Sources">
                <ul className="cx-list">
                  {d.sources.map((s) => {
                    const link = sourceLink(s.source);
                    return (
                      <li key={s.id} className="cx-source">
                        <p className="cx-source-label">{s.label}</p>
                        <p className="cx-source-value">{s.value}</p>
                        <p className="cx-source-meta">
                          <span>{SOURCE_KIND[s.kind] ?? s.kind}</span>
                          {s.asOf && <span>as of {s.asOf}</span>}
                          {link &&
                            (link.href ? (
                              <a href={link.href} target="_blank" rel="noreferrer noopener">
                                {link.text}
                              </a>
                            ) : (
                              <span>{link.text}</span>
                            ))}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </DataSection>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}

/** Drawer rising from the bottom of the centre area: assumptions, likelihoods, stakeholder effects, reasoning, sources. */
export function DataDrawer({ view, open, onClose }: DataDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div key="backdrop" className="cx-drawer-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} />
        )}
        {open && (
          <motion.section
            key="drawer"
            className="cx-drawer"
            role="dialog"
            aria-label="Data"
            onKeyDown={keepKeys}
            initial={{ y: "100%" }}
            animate={{ y: "0%" }}
            exit={{ y: "100%", transition: { type: "spring", stiffness: 300, damping: 36 } }}
            transition={{ type: "spring", stiffness: 210, damping: 27, mass: 0.95 }}
            transformTemplate={translate3d}
          >
            <header className="cx-drawer-head">
              <div className="cx-drawer-heading">
                <h2 className="cx-panel-title">Data</h2>
                {view.data.method && <p className="cx-method">{view.data.method}</p>}
              </div>
              <button ref={closeRef} type="button" className="cx-close" onClick={onClose}>
                <span>Close</span>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="m2.5 2.5 7 7m0-7-7 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              </button>
            </header>
            <div className="cx-drawer-body">
              <AnimatePresence mode="wait">
                <DrawerBody key={view.nodeId} view={view} />
              </AnimatePresence>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
