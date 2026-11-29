// "Write your own decision": maps free text (English or Finnish) to the closest modelled decisions.
// Deterministic keyword matching, no LLM. The user always sees and confirms the mapping before anything runs.
import type { OptionView, Scenario } from "../engine";

/** Extra words (incl. Finnish) that point to a decision. */
const SYNONYMS: Record<string, string[]> = {
  pilot_stores: ["pilot", "store", "stores", "shop", "myymälä", "myymälöitä", "kauppa", "avaa", "open", "pääkaupunkiseutu", "helsinki"],
  cluster_stores: ["cluster", "six", "6", "tampere", "many stores", "klusteri", "kuusi", "useita myymälöitä", "nopea laajentuminen"],
  fi_3pl: ["3pl", "warehouse", "logistics", "distribution", "varasto", "logistiikka", "jakelukeskus", "jakelu"],
  webshop: ["online", "webshop", "e-commerce", "ecommerce", "web", "verkkokauppa", "netti", "nouto"],
  hire_cm: ["country manager", "manager", "local leader", "hire", "maajohtaja", "johtaja", "palkkaa", "rekrytoi", "myyntijohtaja", "local team"],
  nordic_hub: ["nordic", "hq", "headquarters", "distributed", "pääkonttori", "ruotsista", "keskitetty", "hajautettu"],
  poach_managers: ["poach", "recruit", "competitor staff", "experienced", "motonetilta", "biltemalta", "kokenut", "houkuttele"],
  agency_staff: ["agency", "staffing", "temporary", "henkilöstövuokraus", "vuokratyö", "keikka", "ulkoistettu"],
  margin_bonus: ["bonus", "incentive", "commission", "margin", "palkkio", "kannustin", "kate", "provisio"],
  finnish_cx: ["finnish", "language", "customer service", "documentation", "suomi", "suomenkielinen", "kieli", "asiakaspalvelu", "dokumentaatio"],
  nordic_language: ["english", "swedish", "englanti", "ruotsi", "englanniksi"],
  fi_branch: ["branch", "sivuliike", "register", "rekisteröi"],
  fi_subsidiary: ["subsidiary", "oy", "company", "tytäryhtiö", "yhtiö", "local board"],
  join_tes: ["tes", "collective agreement", "union", "employers association", "työehtosopimus", "työehto", "kaupan liitto", "palta"],
  exclusive_tyre: ["exclusive", "partner", "partnership", "tyre hotel", "rengashotelli", "kumppani", "yksinoikeus"],
  own_tyre_service: ["tyre fitting", "service", "own service", "renkaanvaihto", "rengaspalvelu", "huolto"],
  price_below: ["price", "cheaper", "discount", "below", "hinta", "halvempi", "alennus", "hinnoittelu"],
  b2b_programme: ["b2b", "workshop", "garage", "trade", "korjaamo", "yritysasiakas", "kumppanikorjaamo"],
  brand_campaign: ["brand", "campaign", "marketing", "advertising", "brändi", "kampanja", "markkinointi", "mainonta", "tunnettuus"],
  decision_rights: ["decision rights", "governance", "responsibilities", "raci", "päätösvalta", "vastuut", "roolit", "sopimus päätösvallasta"],
  shared_targets: ["targets", "shared goals", "kpi", "tavoitteet", "yhteiset tavoitteet", "mittarit"],
};

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ");

export function matchDecisions(sc: Scenario, options: OptionView[], text: string): OptionView[] {
  const q = ` ${norm(text)} `;
  if (q.trim().length < 3) return [];
  const words = q.split(/\s+/).filter((w) => w.length > 3);
  const scored = options
    .filter((o) => !o.blockedBy.includes("Already decided on this path"))
    .map((o) => {
      const d = sc.decisions.find((x) => x.id === o.id)!;
      let score = 0;
      for (const s of SYNONYMS[o.id] ?? []) if (q.includes(` ${s}`) || (s.length > 5 && q.includes(s))) score += s.includes(" ") ? 3 : 2;
      const hay = norm(`${d.title} ${d.summary}`);
      for (const w of words) if (hay.includes(w)) score += 1;
      return { o, score: score + (o.feasible ? 0.5 : 0) };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((x) => x.o);
}
