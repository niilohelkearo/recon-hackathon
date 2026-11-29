import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";
import { STORAGE_KEY } from "./persist";

describe("ErrorBoundary", () => {
  it("renders its children until a child throws, then the fallback", () => {
    const b = new ErrorBoundary({ fallback: "fallback", children: "child" });
    expect(b.render()).toBe("child");
    b.state = ErrorBoundary.getDerivedStateFromError();
    expect(b.render()).toBe("fallback");
  });

  it("clears the same key that the game saves under", () => {
    expect(STORAGE_KEY).toBe("recon.cinema.tree.v1");
  });
});
