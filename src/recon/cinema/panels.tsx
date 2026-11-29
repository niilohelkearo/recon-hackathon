// CONTRACT STUB — Task 4 replaces these bodies (PROMPT_UI_CINEMATIC §5C, §5D, §5E, §2 panel transitions).
// Props are the contract used by App.tsx (Task 3). Panels are full-height columns; App gives them their grid cell.
import type { StageView } from "../engine/stageTypes";

export interface PanelProps {
  view: StageView;
}

/** Far-left full-height Threats column (threats, blind spots, stakeholder effects, embedded world views). */
export function ThreatsPanel({ view }: PanelProps) {
  return <aside className="cx-panel cx-left"><h2>Threats</h2>{view.threats.items.map((t) => <p key={t.key}>{t.title}</p>)}</aside>;
}

/** Far-right full-height AI analysis column with the "Ask a question about this situation..." field at the bottom. */
export function AnalysisPanel({ view }: PanelProps) {
  return <aside className="cx-panel cx-right"><h2>AI analysis</h2><p>{view.analysis.headline}</p><input placeholder="Ask a question about this situation..." /></aside>;
}

export interface DataDrawerProps extends PanelProps {
  open: boolean;
  onClose: () => void;
}

/** Drawer rising from the bottom of the centre area: assumptions, likelihoods, stakeholder effects, reasoning, sources. */
export function DataDrawer({ view, open, onClose }: DataDrawerProps) {
  if (!open) return null;
  return <div className="cx-drawer" onClick={onClose}><h2>Data</h2><p>{view.data.method}</p></div>;
}
