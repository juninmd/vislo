import { describe, expect, it } from "vitest";
import { secondsToMs } from "./seconds-input";

describe("secondsToMs", () => {
  // The backend stores u32 ms and clamps to 500..60000; an unclamped value fails the whole save.
  it("clamps an oversized display time so the save still reaches the backend", () => {
    expect(secondsToMs("5000000", 4000, 0.5, 60)).toBe(60000);
  });

  it("clamps a too-small display time up to the minimum", () => {
    expect(secondsToMs("0.1", 4000, 0.5, 60)).toBe(500);
  });

  it("keeps the fallback for a blank or non-numeric field", () => {
    expect(secondsToMs("  ", 4000, 0.5, 60)).toBe(4000);
    expect(secondsToMs("abc", 4000, 0.5, 60)).toBe(4000);
  });

  it("keeps in-range values exact", () => {
    expect(secondsToMs("2.5", 4000, 0.5, 60)).toBe(2500);
  });
});
