import { describe, expect, it } from "vitest";
import type { StageView } from "../engine/stageTypes";
import { askLocal, tokens } from "./askLocal";
import { mockStage } from "./mockStage";

const view = mockStage(1, { id: "fi_branch", title: "Register a Finnish branch (sivuliike)" }, []);

const QUESTIONS = [
  "What is the biggest risk right now?",
  "Why can't we open pilot stores?",
  "What should we do next?",
  "How does the labour market affect us?",
  "What about the union?",
  "How will Motonet react?",
  "Are there any blind spots?",
  "Which world view are we in?",
  "How much cash does this use?",
  "How likely is the country manager hire to succeed?",
  "Is there an opportunity here?",
  "Who reacts to this?",
  "What about the competitors?",
  "Tell me about the 3PL warehouse",
  "Mikä on suurin riski?",
  "banana",
];

function emptyView(): StageView {
  return {
    nodeId: "empty",
    quarterLabel: "Q1 2027",
    current: null,
    question: "Should the company enter?",
    company: "Company",
    previousOptions: [],
    decisions: [],
    blocked: [],
    threats: { items: [], worldViews: [] },
    analysis: { headline: "", notPossibleYet: [], keepInMind: [] },
    data: { assumptions: [], stakeholderEffects: [], reasoning: [], numbers: [], method: "", sources: [] },
  };
}

describe("askLocal", () => {
  it("is deterministic", () => {
    for (const q of QUESTIONS) expect(askLocal(view, q)).toEqual(askLocal(view, q));
  });

  it("answers every question with a short, non-empty text", () => {
    for (const q of QUESTIONS) {
      const a = askLocal(view, q);
      expect(a.text.length, q).toBeGreaterThan(20);
      expect(a.text.length, q).toBeLessThan(520);
      expect(a.text, q).not.toMatch(/undefined|NaN|\[object/);
    }
  });

  it("never invents a number: every digit run in an answer is already in the view", () => {
    const haystack = JSON.stringify(view);
    for (const q of QUESTIONS) {
      for (const n of askLocal(view, q).text.match(/\d+(?:[.,]\d+)?/g) ?? []) expect(haystack, `${q} -> ${n}`).toContain(n);
      expect(askLocal(view, q).text, q).not.toContain("%");
    }
  });

  it("does not leak likelihood figures into the panel", () => {
    const a = askLocal(view, "How likely is the country manager hire to succeed?");
    expect(a.text).not.toMatch(/0\.\d|\d\s?%/);
  });

  it("routes risk questions to the most severe threat", () => {
    const a = askLocal(view, "What is the biggest risk right now?");
    expect(a.topic).toBe("threat");
    expect(a.text).toContain("Nordic management pulls local decisions back to HQ");
  });

  it("explains a blocked option by name", () => {
    const a = askLocal(view, "Why can't we open pilot stores?");
    expect(a.topic).toBe("blocked");
    expect(a.text).toContain("Open 2 pilot stores");
    expect(a.text.toLowerCase()).toContain("needs a finnish legal entity or branch");
  });

  it("lists what is blocked when no option is named", () => {
    const a = askLocal(view, "What is blocked?");
    expect(a.topic).toBe("blocked");
    expect(a.text).toContain("Launch B2B fleet sales");
  });

  it("suggests from the Analyst's suggested options", () => {
    const a = askLocal(view, "What should we do next?");
    expect(a.topic).toBe("decision");
    expect(a.text).toContain("Hire Finnish country manager");
  });

  it("matches a world view and says it is not a choice", () => {
    const a = askLocal(view, "How does the labour market affect us?");
    expect(a.topic).toBe("worldview");
    expect(a.text.startsWith("Labour market B")).toBe(true);
    expect(a.text).toContain("No Finnish-speaking store managers available");
    const b = askLocal(view, "Which world view are we in?");
    expect(b.topic).toBe("worldview");
    expect(b.text).toContain("Macro scenario C");
    expect(b.text).toMatch(/do not choose/);
  });

  it("matches stakeholders by group word and by name", () => {
    expect(askLocal(view, "What about the union?").text).toContain("PAM (union)");
    const c = askLocal(view, "What about the competitors?");
    expect(c.topic).toBe("stakeholder");
    expect(c.text).toContain("Motonet");
    expect(askLocal(view, "How will Motonet react?").text).toContain("Motonet");
  });

  it("finds blind spots and opportunities", () => {
    expect(askLocal(view, "Are there any blind spots?").text).toContain("Decision rights are never discussed in the records");
    const o = askLocal(view, "Is there an opportunity here?");
    expect(o.topic).toBe("opportunity");
    expect(o.text).toContain("Finnish-language service");
  });

  it("sends number questions to the Data drawer instead of quoting figures", () => {
    const a = askLocal(view, "How much cash does this use?");
    expect(a.topic).toBe("data");
    expect(a.text).toContain("Open Data");
    expect(a.text).not.toMatch(/\d/);
  });

  it("answers about a specific decision on the table", () => {
    const a = askLocal(view, "Tell me about the 3PL warehouse");
    expect(a.topic).toBe("decision");
    expect(a.text).toContain("Contract a Finnish 3PL warehouse");
    expect(a.text).toContain("stakeholder reaction");
  });

  it("understands a Finnish risk question", () => {
    expect(askLocal(view, "Mikä on suurin riski?").topic).toBe("threat");
  });

  it("falls back to the situation headline", () => {
    const a = askLocal(view, "banana");
    expect(a.topic).toBe("situation");
    expect(a.text).toContain(view.analysis.headline);
  });

  it("returns nothing for an empty question", () => {
    expect(askLocal(view, "   ")).toEqual({ topic: "none", text: "" });
  });

  it("stays calm on an empty view", () => {
    const e = emptyView();
    for (const q of QUESTIONS) {
      const a = askLocal(e, q);
      expect(a.text.length, q).toBeGreaterThan(10);
      expect(a.text, q).not.toMatch(/undefined|NaN|\d/);
    }
    expect(askLocal(e, "What is the biggest risk?").text).toBe("No active threats this quarter.");
  });

  it("tokenises without stop words and with light stemming", () => {
    expect(tokens("Why can't we open the pilot stores?")).toEqual(["open", "pilot", "store"]);
  });
});
