import { describe, expect, it } from "vitest";
import { clampToViewport } from "./context-menu";

describe("clampToViewport", () => {
  it("keeps the click point when the box fits", () => {
    expect(clampToViewport(100, 220, 640)).toBe(100);
  });
  it("pulls a box back from the far edge", () => {
    expect(clampToViewport(635, 220, 640)).toBe(420);
  });
  it("pins a box taller than the window to 0 so its top stays reachable", () => {
    expect(clampToViewport(470, 511, 480)).toBe(0);
  });
});
