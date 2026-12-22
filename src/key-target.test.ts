import { describe, expect, it } from "vitest";
import { ownsKey } from "./key-target";

const input = (type: string) => ({ tagName: "INPUT", type });

describe("ownsKey", () => {
  it("lets shortcuts work right after a checkbox was ticked, except the key that ticks it", () => {
    for (const key of ["ArrowRight", "g", "s", "Home"]) expect(ownsKey(input("checkbox"), key)).toBe(false);
    expect(ownsKey(input("checkbox"), " ")).toBe(true);
  });

  it("leaves Space and Enter to a focused button, so it is pressed instead of the picture changing", () => {
    expect(ownsKey({ tagName: "BUTTON" }, " ")).toBe(true);
    expect(ownsKey({ tagName: "BUTTON" }, "Enter")).toBe(true);
    expect(ownsKey({ tagName: "BUTTON" }, "ArrowRight")).toBe(false);
  });

  it("gives a slider its movement keys only", () => {
    expect(ownsKey(input("range"), "ArrowLeft")).toBe(true);
    expect(ownsKey(input("range"), "g")).toBe(false);
  });

  it("keeps every key but Escape in fields that take typing or type-ahead", () => {
    for (const el of [input("number"), { tagName: "SELECT" }]) {
      expect(ownsKey(el, "1")).toBe(true);
      expect(ownsKey(el, "Escape")).toBe(false);
    }
  });

  it("claims nothing when the page itself has the focus", () => {
    expect(ownsKey({ tagName: "BODY" }, " ")).toBe(false);
    expect(ownsKey(null, " ")).toBe(false);
  });
});
