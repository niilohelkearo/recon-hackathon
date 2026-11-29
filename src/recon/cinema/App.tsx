// Cinematic UI (docs/recon-core/PROMPT_UI_CINEMATIC.md): Threats | decision stage | AI analysis.
// The user goes straight from one decision to the next; world views live inside the Threats panel only.
import { useCallback, useState } from "react";
import { EmptyPanel, ErrorBoundary, StageFallback } from "./ErrorBoundary";
import { Stage } from "./Stage";
import { AnalysisPanel, DataDrawer, ThreatsPanel } from "./panels";
import { useGame } from "./useGame";
import "./cinema.css";

export function App() {
  const game = useGame();
  const [data, setData] = useState(false);
  const toggleData = useCallback(() => setData((v) => !v), []);
  const closeData = useCallback(() => setData(false), []);
  return (
    <div className="cx-app">
      <ErrorBoundary fallback={<EmptyPanel side="left" />}>
        <ThreatsPanel view={game.view} />
      </ErrorBoundary>
      <ErrorBoundary fallback={<StageFallback />}>
        <Stage view={game.view} onDecide={game.decide} onReset={game.reset} dataOpen={data} onToggleData={toggleData} />
      </ErrorBoundary>
      <ErrorBoundary fallback={<EmptyPanel side="right" />}>
        <AnalysisPanel view={game.view} />
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <DataDrawer view={game.view} open={data} onClose={closeData} />
      </ErrorBoundary>
    </div>
  );
}
