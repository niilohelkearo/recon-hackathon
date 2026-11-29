// The reserved carousel slot (§5B.4): a bare underlined field inside a sparse cloud. Typing only: it does not
// submit anything and does not start a simulation.
import { useEffect, useRef, useState } from "react";

export function OwnDecision({ active }: { active: boolean }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  // Rotated away from the front: the field lets go of the keyboard so ← → turn the ring again.
  useEffect(() => {
    if (!active) ref.current?.blur();
  }, [active]);

  return (
    <label className="cx-own" data-active={active || undefined}>
      <input
        ref={ref}
        className="cx-own-input"
        type="text"
        value={text}
        placeholder="Write your own decision"
        aria-label="Write your own decision"
        autoComplete="off"
        spellCheck={false}
        tabIndex={active ? 0 : -1}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
        }}
        onClick={(e) => {
          if (active) e.stopPropagation();
        }}
      />
      <span className="cx-own-line" aria-hidden="true" />
    </label>
  );
}
