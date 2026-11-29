// Dev page for the visual check: /src/recon/cinema/particles/demo.html
//   ?hover=<i>   synthetic pointer parked on cloud i (mouse reaction in headless screenshots)
//   ?resize=1    clouds change size/density after 1.2 s (re-target check)
//   ?flip=1      wrap each cloud in a framer-motion `layout` box (FLIP: transform scale, then final size); click a cloud to toggle
//   ?n=10        ten large dense clouds (performance check; see the step time in the corner)
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion } from "framer-motion";
import "@fontsource/inter-tight/400.css";
import { ParticleCloud } from "../ParticleCloud";
import { loopStats } from "./loop";

const q = new URLSearchParams(location.search);
const hover = q.get("hover");
const resize = q.has("resize");
const many = Number(q.get("n") ?? 0);
const Box = q.has("flip") ? motion.div : "div";

const base = [
  { label: "Dense", w: 480, h: 200, density: 1 },
  { label: "Likely", w: 340, h: 170, density: 0.7 },
  { label: "Even", w: 280, h: 150, density: 0.45 },
  { label: "Sparse", w: 220, h: 130, density: 0.15 },
  { label: "Accent", w: 340, h: 170, density: 0.7, accent: true },
  { label: "Dim", w: 340, h: 170, density: 0.7, dim: 0.3 },
];

function Demo() {
  const [alt, setAlt] = useState(false);
  const [stats, setStats] = useState("");
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!resize) return;
    const id = setTimeout(() => setAlt(true), 1200);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setStats(`${loopStats.clouds} clouds · ${loopStats.avgStepMs.toFixed(2)} ms/frame`), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (hover === null) return;
    const park = () => {
      const el = wrap.current?.querySelectorAll<HTMLElement>("[data-cloud]")[Number(hover)]?.firstElementChild;
      if (!el) return;
      const r = el.getBoundingClientRect();
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: r.left + r.width / 2 + 20, clientY: r.top + r.height / 2 + 8 }));
    };
    const id = setInterval(park, 100);
    return () => clearInterval(id);
  }, []);

  const items = many > 0 ? Array.from({ length: many }, (_, i) => ({ label: `Cloud ${String.fromCharCode(65 + i)}`, w: 420, h: 180, density: 1, accent: i === 0 })) : base;

  return (
    <div ref={wrap} style={{ minHeight: "100vh", display: "flex", flexWrap: "wrap", gap: many > 0 ? 8 : 56, alignItems: "center", justifyContent: "center", padding: 48, boxSizing: "border-box" }}>
      {items.map((c, i) => {
        const grow = alt && i % 2 === 0;
        const shrink = alt && i % 2 === 1;
        const k = grow ? 1.3 : shrink ? 0.7 : 1;
        return (
          <Box key={c.label} data-cloud {...(Box === "div" ? {} : { layout: true, transition: { duration: 1.4, ease: [0.22, 1, 0.36, 1] } })}>
            <ParticleCloud
              width={Math.round(c.w * k)}
              height={Math.round(c.h * k)}
              density={alt ? Math.min(1, Math.max(0.15, 1.15 - c.density)) : c.density}
              accent={"accent" in c ? c.accent : false}
              dim={"dim" in c ? c.dim : 1}
              seed={c.label}
              onClick={() => setAlt((v) => !v)}
              ariaLabel={c.label}
            >
              <span style={{ fontSize: 17, letterSpacing: "0.01em" }}>{c.label}</span>
            </ParticleCloud>
          </Box>
        );
      })}
      <div style={{ position: "fixed", left: 16, bottom: 12, fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{stats}</div>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Demo />);
