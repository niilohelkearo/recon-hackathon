// Local, deterministic answers for the "Ask a question about this situation..." field (PROMPT_UI_CINEMATIC §5D).
// No model call, no network: the answer is composed only from the StageView the panels already show.
// Rule: never invent a number. Likelihoods are put in words; exact figures stay in the Data drawer.
import type { Friction, Stakeholder, StageDecision, StageThreat, StageView, WorldView } from "../engine/stageTypes";

export type AskTopic = "decision" | "blocked" | "threat" | "blindspot" | "worldview" | "stakeholder" | "opportunity" | "data" | "situation" | "none";

export interface AskAnswer {
  topic: AskTopic;
  text: string;
}

export const FRICTION_LABEL: Record<Friction, string> = {
  internal: "internal friction",
  talent: "talent shortage",
  language: "language barrier",
  legal: "legal delay",
  stakeholder: "stakeholder reaction",
  capacity: "capacity",
  market: "market",
};

export const STAKEHOLDER_LABEL: Record<Stakeholder, string> = {
  employees: "employees",
  suppliers: "suppliers",
  partners: "partners",
  authorities: "authorities",
  competitors: "competitors",
  leadership: "leadership",
  customers: "customers",
};

const STOP = new Set(
  (
    "the a an and or but of to in on at for from with without by as is are was were be been being it its this that these those there here " +
    "we us our you your they them their i me my do does did done can could should would will shall may might must have has had not no yes " +
    "what which who whom whose when where why how about into over under than then so if any some all more most much many very just also " +
    "happen happens happening going go get gets tell say explain show give please now right still yet situation thing things " +
    // generic domain words: they pick the topic (see INTENTS), they must not pick one specific row
    "risk risks threat threats danger decision decisions option options choice choices world view views scenario scenarios stakeholder stakeholders " +
    "blocked block possible impossible next best biggest worst main top likely likelihood probability chance number numbers data"
  ).split(/\s+/),
);

function stem(t: string): string {
  if (t.length > 5 && t.endsWith("ing")) return t.slice(0, -3);
  if (t.length > 4 && t.endsWith("ies")) return `${t.slice(0, -3)}y`;
  if (t.length > 4 && t.endsWith("ed")) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

/** Lower-cased, accent-free, stop-word-free, lightly stemmed tokens. */
export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOP.has(t))
    .map(stem);
}

type Intent = Exclude<AskTopic, "none" | "situation"> | "stakeholders";

// First match wins, so the order is the priority. A few Finnish stems are included: the audience is Finnish.
const INTENTS: [Intent, RegExp][] = [
  ["blocked", /\b(can'?t|cannot|not possible|impossible|blocked|blocking|blocks?|unable|prerequisite|requires?|unlock|not yet|este|esteet|miksi ei)\b/],
  ["blindspot", /\b(blind|missing|missed|overlook\w*|forgot\w*|forget\w*|records?|never discussed|assum\w*|sokea\w*)\b/],
  ["opportunity", /\b(opportunit\w*|upside|advantage|mahdollisuu\w*)\b/],
  ["worldview", /\b(world ?views?|macro\w*|scenarios?|regulat\w*|labou?r market|economy|economic|environment|background|maailmankuv\w*|skenaario\w*)\b/],
  ["data", /\b(how much|how many|numbers?|figures?|cash|cost|costs|euros?|percent\w*|probabilit\w*|how likely|likelihood|odds|luvut|todennakoisyy\w*)\b|[%€]/],
  ["threat", /\b(risks?|risky|threats?|danger\w*|go wrong|goes wrong|worry|worried|worst|fail\w*|uhka\w*|uhat|riski\w*)\b/],
  ["stakeholders", /\b(stakeholders?|who reacts?|reactions?|react|resist\w*|oppos\w*|sidosryhm\w*)\b/],
  ["decision", /\b(should|recommend\w*|suggest\w*|advice|advise|best|next|options?|choose|choice|decide|decisions?|what to do|what do we do|paatos\w*|suositu\w*|seuraavaksi)\b/],
];

const INTENT_KIND: Partial<Record<Intent, "decision" | "blocked" | "threat" | "worldview" | "effect">> = {
  blocked: "blocked",
  worldview: "worldview",
  threat: "threat",
  stakeholders: "effect",
  decision: "decision",
};

const STAKEHOLDER_WORDS: [Stakeholder, RegExp][] = [
  ["employees", /\b(employees?|staff|workers?|workforce|unions?|personnel|tyontekij\w*|henkilost\w*)\b/],
  ["suppliers", /\b(suppliers?|vendors?|toimittaj\w*)\b/],
  ["partners", /\b(partners?|partnerships?|kumppan\w*)\b/],
  ["authorities", /\b(authorit\w*|regulators?|government|viranomai\w*)\b/],
  ["competitors", /\b(competitors?|competition|rivals?|incumbents?|kilpailij\w*)\b/],
  ["leadership", /\b(leadership|management|managers|board|headquarters|hq|executives?|johto|hallitus)\b/],
  ["customers", /\b(customers?|consumers?|buyers?|asiakk\w*|asiakas)\b/],
];

function plain(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

/** Trim and make sure the fragment ends like a sentence. */
function sentence(s: string): string {
  const t = s.trim();
  if (!t) return "";
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

function bare(s: string): string {
  return s.trim().replace(/[.!?…]+$/, "");
}

/** Titles and reasons come from the scenario and often start with a proper noun ("Nordic", "Motonet"), so they are quoted as written. */
function lowerFirst(s: string): string {
  return s;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Likelihood in words, never as a figure. */
function shareWord(share: number | undefined): string {
  if (share === undefined) return "";
  if (share >= 0.5) return "It shows up in most of the simulated runs";
  if (share >= 0.25) return "It shows up in a fair share of the simulated runs";
  if (share >= 0.08) return "It shows up in a minority of the simulated runs";
  return "It is rare in the simulated runs, but costly when it happens";
}

function landingWord(d: StageDecision): string {
  const basis = d.basis === "empirical" ? "empirical basis" : d.basis === "model" ? "model estimate" : "assumption";
  const w = d.realisation >= 0.75 ? "It usually lands as intended" : d.realisation >= 0.5 ? "It lands as intended more often than not" : "It often does not land as intended";
  return `${w} (${basis})`;
}

interface Candidate {
  kind: "decision" | "blocked" | "threat" | "worldview" | "effect";
  index: number;
  title: Set<string>;
  extra: Set<string>;
}

function candidates(view: StageView): Candidate[] {
  const out: Candidate[] = [];
  const add = (kind: Candidate["kind"], index: number, title: string, extra: string) => {
    const t = new Set(tokens(title));
    out.push({ kind, index, title: t, extra: new Set(tokens(extra).filter((x) => !t.has(x))) });
  };
  view.decisions.forEach((d, i) => add("decision", i, d.title, d.summary));
  view.blocked.forEach((b, i) => add("blocked", i, b.title, ""));
  view.analysis.notPossibleYet.forEach((b, i) => {
    if (!view.blocked.some((x) => x.title === b.title)) add("blocked", view.blocked.length + i, b.title, "");
  });
  view.threats.items.forEach((t, i) => add("threat", i, t.title, `${t.why} ${t.signal ?? ""}`));
  view.threats.worldViews.forEach((w, i) => add("worldview", i, w.title, w.summary));
  view.data.stakeholderEffects.forEach((e, i) => add("effect", i, e.who, ""));
  return out;
}

/** Best specific row for the question: rare words count more than words that appear in many rows. */
function bestCandidate(view: StageView, q: string[], only?: Candidate["kind"]): { c: Candidate; score: number } | null {
  const cs = candidates(view);
  const df = new Map<string, number>();
  for (const c of cs) for (const t of new Set([...c.title, ...c.extra])) df.set(t, (df.get(t) ?? 0) + 1);
  let best: { c: Candidate; score: number } | null = null;
  for (const c of cs) {
    if (only && c.kind !== only) continue;
    let score = 0;
    for (const t of new Set(q)) {
      if (c.title.has(t)) score += 2 / (df.get(t) ?? 1);
      else if (c.extra.has(t)) score += 1 / (df.get(t) ?? 1);
    }
    if (score > 0 && (!best || score > best.score + 1e-9)) best = { c, score };
  }
  return best;
}

function blockedRows(view: StageView): { title: string; why: string }[] {
  const rows = view.analysis.notPossibleYet.map((b) => ({ title: b.title, why: b.why }));
  for (const b of view.blocked) if (!rows.some((r) => r.title === b.title)) rows.push({ title: b.title, why: b.why.join("; ") });
  return rows;
}

function unlockHint(view: StageView, why: string): string {
  const w = new Set(tokens(why));
  let best: { d: StageDecision; n: number } | null = null;
  for (const d of view.decisions) {
    const n = tokens(d.title).filter((t) => w.has(t)).length;
    if (n >= 2 && (!best || n > best.n)) best = { d, n };
  }
  return best ? ` The closest option on the table: "${bare(best.d.title)}".` : "";
}

function threatText(view: StageView, t: StageThreat): string {
  const wv = t.worldViewIds.map((id) => view.threats.worldViews.find((w) => w.id === id)).filter((w): w is WorldView => !!w);
  const parts = [sentence(t.title), t.why && plain(t.why) !== "not in records" ? sentence(`Why: ${lowerFirst(bare(t.why))}`) : ""];
  if (t.kind === "blindspot") parts.push("It is a blind spot: the leadership records do not cover it.");
  if (t.signal) parts.push(sentence(`Watch for: ${lowerFirst(bare(t.signal))}`));
  if (wv.length) parts.push(sentence(`More likely under ${list(wv.map((w) => `"${bare(w.title)}"`))}`));
  else if (t.share !== undefined) parts.push(sentence(shareWord(t.share)));
  return parts.filter(Boolean).join(" ");
}

function worldViewText(view: StageView, w: WorldView): string {
  const raised = w.raises.map((k) => view.threats.items.find((t) => t.key === k)).filter((t): t is StageThreat => !!t);
  const parts = [sentence(`${bare(w.title)}: ${lowerFirst(bare(w.summary))}`)];
  if (w.signal) parts.push(sentence(`Signal: ${lowerFirst(bare(w.signal))}`));
  if (raised.length) parts.push(sentence(`It raises: ${raised.slice(0, 2).map((t) => lowerFirst(bare(t.title))).join("; ")}`));
  parts.push("World views run in the background; they are not a choice.");
  return parts.join(" ");
}

function decisionText(d: StageDecision): string {
  const parts = [sentence(`"${bare(d.title)}": ${lowerFirst(bare(d.summary))}`), sentence(landingWord(d))];
  if (d.frictions.length) parts.push(sentence(`Expect ${list(d.frictions.map((f) => FRICTION_LABEL[f]))}`));
  if (d.suggested && d.reason) parts.push(sentence(`The Analyst suggests it: ${lowerFirst(bare(d.reason))}`));
  return parts.join(" ");
}

function stakeholderText(view: StageView, s: Stakeholder): string | null {
  const effects = view.data.stakeholderEffects.filter((e) => e.stakeholder === s);
  const threats = view.threats.items.filter((t) => t.stakeholder === s);
  if (!effects.length && !threats.length) return null;
  const parts: string[] = [];
  for (const e of effects.slice(0, 2)) parts.push(sentence(`${e.who}: ${lowerFirst(bare(e.effect))}`));
  if (threats.length) parts.push(sentence(`Threat from this side: ${lowerFirst(bare(threats[0].title))}`));
  return parts.join(" ");
}

function answerCandidate(view: StageView, c: Candidate): AskAnswer {
  switch (c.kind) {
    case "decision":
      return { topic: "decision", text: decisionText(view.decisions[c.index]) };
    case "blocked": {
      const title = [...view.blocked.map((b) => b.title), ...view.analysis.notPossibleYet.map((b) => b.title)][c.index];
      const row = blockedRows(view).find((r) => r.title === title) ?? blockedRows(view)[0];
      return { topic: "blocked", text: `${sentence(`"${bare(row.title)}" is not possible yet: ${lowerFirst(bare(row.why))}`)}${unlockHint(view, row.why)}` };
    }
    case "threat": {
      const t = view.threats.items[c.index];
      return { topic: t.kind === "blindspot" ? "blindspot" : "threat", text: threatText(view, t) };
    }
    case "worldview":
      return { topic: "worldview", text: worldViewText(view, view.threats.worldViews[c.index]) };
    case "effect": {
      const e = view.data.stakeholderEffects[c.index];
      const dir = e.direction > 0 ? "They lean in favour." : e.direction < 0 ? "They push against it." : "They are neutral for now.";
      const t = view.threats.items.find((x) => x.stakeholder === e.stakeholder);
      return { topic: "stakeholder", text: [sentence(`${e.who}: ${lowerFirst(bare(e.effect))}`), dir, t ? sentence(`Related threat: ${lowerFirst(bare(t.title))}`) : ""].filter(Boolean).join(" ") };
    }
  }
}

function answerIntent(view: StageView, intent: Intent): AskAnswer {
  switch (intent) {
    case "blocked": {
      const rows = blockedRows(view);
      if (!rows.length) return { topic: "blocked", text: "Nothing is blocked at this step. Every option on the table can be taken now." };
      const text = `Not possible yet: ${rows.slice(0, 3).map((r) => `"${bare(r.title)}" (${lowerFirst(bare(r.why))})`).join("; ")}.`;
      return { topic: "blocked", text: text + unlockHint(view, rows[0].why) };
    }
    case "blindspot": {
      const spots = view.threats.items.filter((t) => t.kind === "blindspot");
      const weak = view.analysis.keepInMind.filter((k) => k.tag === "WEAK SPOT");
      if (!spots.length && !weak.length) return { topic: "blindspot", text: "No blind spot is flagged against the leadership records at this step." };
      const parts = spots.slice(0, 2).map((t) => sentence(`Blind spot: ${lowerFirst(bare(t.title))}`));
      for (const k of weak.slice(0, 1)) parts.push(sentence(`Weak spot: ${lowerFirst(bare(k.text))}${k.records ? ` (${bare(k.records)})` : ""}`));
      return { topic: "blindspot", text: parts.join(" ") };
    }
    case "opportunity": {
      const ops = view.analysis.keepInMind.filter((k) => k.tag === "OPPORTUNITY");
      if (!ops.length) return { topic: "opportunity", text: "No clear opportunity is flagged at this step. The analysis is about risks and weak spots right now." };
      return { topic: "opportunity", text: ops.slice(0, 2).map((k) => sentence(k.text)).join(" ") };
    }
    case "worldview": {
      const ws = [...view.threats.worldViews].sort((a, b) => b.share - a.share);
      if (!ws.length) return { topic: "worldview", text: "No background world view stands out at this step." };
      const parts = [sentence(`The background the runs lean towards most: ${bare(ws[0].title)}`), sentence(ws[0].summary)];
      if (ws.length > 1) parts.push(sentence(`Also in play: ${list(ws.slice(1, 3).map((w) => `"${bare(w.title)}"`))}`));
      parts.push("You do not choose between them; they shape which threats grow.");
      return { topic: "worldview", text: parts.join(" ") };
    }
    case "data": {
      const labels = view.data.numbers.map((n) => lowerFirst(n.label));
      const what = labels.length ? ` It holds ${list(labels.slice(0, 4))} with their ranges, and the likelihood of each option with its basis.` : " It holds the likelihood of each option with its basis.";
      return { topic: "data", text: `Figures are kept out of this panel on purpose. Open Data (bottom right).${what}` };
    }
    case "threat": {
      const ts = [...view.threats.items].sort((a, b) => b.severity - a.severity);
      if (!ts.length) return { topic: "threat", text: "No active threats this quarter." };
      const parts = [sentence(`The most severe threat now: ${lowerFirst(bare(ts[0].title))}`)];
      if (ts[0].why && plain(ts[0].why) !== "not in records") parts.push(sentence(`Why: ${lowerFirst(bare(ts[0].why))}`));
      if (ts[0].signal) parts.push(sentence(`Watch for: ${lowerFirst(bare(ts[0].signal))}`));
      return { topic: "threat", text: parts.join(" ") };
    }
    case "stakeholders": {
      const es = view.data.stakeholderEffects;
      if (!es.length) {
        const ts = view.threats.items.filter((t) => t.stakeholder);
        if (!ts.length) return { topic: "stakeholder", text: "No stakeholder reaction is recorded at this step." };
        return { topic: "stakeholder", text: ts.slice(0, 2).map((t) => sentence(`${STAKEHOLDER_LABEL[t.stakeholder!]}: ${lowerFirst(bare(t.title))}`)).join(" ") };
      }
      const order = [...es].sort((a, b) => a.direction - b.direction);
      return { topic: "stakeholder", text: order.slice(0, 3).map((e) => sentence(`${e.who}: ${lowerFirst(bare(e.effect))}`)).join(" ") };
    }
    case "decision": {
      if (!view.decisions.length) return { topic: "decision", text: "There is no open option at this step." };
      const sug = view.decisions.filter((d) => d.suggested);
      if (sug.length) {
        const parts = sug.slice(0, 2).map((d) => sentence(`The Analyst suggests "${bare(d.title)}"${d.reason ? `: ${lowerFirst(bare(d.reason))}` : ""}`));
        return { topic: "decision", text: parts.join(" ") };
      }
      const top = [...view.decisions].sort((a, b) => b.weight - a.weight)[0];
      return { topic: "decision", text: `The strongest option on the table: ${decisionText(top)}` };
    }
    case "stakeholder":
      return answerIntent(view, "stakeholders");
  }
}

/**
 * Answer a free-text question from the StageView alone. Deterministic: the same view and question
 * always give the same answer. Order: a named stakeholder group, then one specific row the question
 * clearly points at, then the topic of the question, then a weaker row match, then the situation headline.
 */
export function askLocal(view: StageView, question: string): AskAnswer {
  const raw = plain(question).trim();
  if (!raw) return { topic: "none", text: "" };
  const q = tokens(question);
  const intent = INTENTS.find(([, re]) => re.test(raw))?.[0];
  const best = q.length ? bestCandidate(view, q) : null;

  if (best && best.score >= 1.5) return answerCandidate(view, best.c);

  const who = STAKEHOLDER_WORDS.find(([, re]) => re.test(raw))?.[0];
  if (who) {
    const text = stakeholderText(view, who);
    if (text) return { topic: "stakeholder", text };
  }

  if (intent) {
    // "how does the labour market affect us": the topic is clear, so a weaker match inside that topic is enough
    const kind = INTENT_KIND[intent];
    const within = kind && q.length ? bestCandidate(view, q, kind) : null;
    if (within && within.score >= 0.5) return answerCandidate(view, within.c);
    return answerIntent(view, intent);
  }
  if (best && best.score >= 0.6) return answerCandidate(view, best.c);
  if (who) return { topic: "stakeholder", text: `Nothing is recorded about ${STAKEHOLDER_LABEL[who]} at this step.` };

  const first = view.analysis.keepInMind[0];
  const parts = [sentence(view.analysis.headline), first ? sentence(`Keep in mind: ${lowerFirst(bare(first.text))}`) : ""];
  parts.push("Ask about the threats, what is blocked, the world views, a stakeholder or one of the options.");
  return { topic: "situation", text: parts.filter(Boolean).join(" ") };
}
