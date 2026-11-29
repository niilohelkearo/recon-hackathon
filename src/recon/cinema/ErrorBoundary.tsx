// Keeps one broken part of the screen from blanking the whole demo. Panels and the drawer fall back to an
// empty frame (layout kept); the stage falls back to a calm message and a way to start a new game.
import { Component, type ErrorInfo, type ReactNode } from "react";
import { STORAGE_KEY } from "./persist";

interface Props {
  /** What to show once a child has thrown. */
  fallback: ReactNode;
  children: ReactNode;
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[recon cinema] render error", error, info.componentStack);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Clears the saved game and reloads, so the next load starts at the opening question. */
export function startNewGame() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage may be blocked; the reload still helps */
  }
  window.location.reload();
}

/** The empty column: same frame as a panel, nothing inside. */
export function EmptyPanel({ side }: { side: "left" | "right" }) {
  return <aside className={`cx-panel cx-${side}`} aria-hidden="true" />;
}

export function StageFallback() {
  return (
    <main className="cx-stage cx-stage-error" role="alert">
      <p>Something went wrong — starting a new game</p>
      <button type="button" onClick={startNewGame}>
        New game
      </button>
    </main>
  );
}
