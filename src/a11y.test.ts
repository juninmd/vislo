import { describe, expect, it } from "vitest";
import { spokenPosition, syncPressed } from "./a11y";

describe("spokenPosition", () => {
  it("names the picture and where it is in the folder", () => {
    expect(spokenPosition("praia.jpg", 2, 12)).toBe("praia.jpg, 3 / 12");
  });

  it("leaves the position out for a picture that is alone", () => {
    expect(spokenPosition("praia.jpg", 0, 1)).toBe("praia.jpg");
  });
});

describe("syncPressed", () => {
  const page = (present: string[]) => {
    const pressed: Record<string, string> = {};
    syncPressed((selector) => {
      if (selector.startsWith("#btn-")) return { setAttribute: (_: string, v: string) => (pressed[selector] = v) } as unknown as Element;
      return present.includes(selector) ? ({} as Element) : null;
    });
    return pressed;
  };

  it("marks every button as off when nothing is open", () => {
    expect(page([])).toEqual({ "#btn-strip": "false", "#btn-show": "false", "#btn-info": "false", "#btn-gear": "false", "#btn-grid": "false" });
  });

  it("marks only what is open as on", () => {
    const on = page(["#info.show", "#app.strip-on"]);
    expect(on["#btn-info"]).toBe("true");
    expect(on["#btn-strip"]).toBe("true");
    expect(on["#btn-gear"]).toBe("false");
  });
});
