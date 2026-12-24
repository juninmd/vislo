import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hud, titleFor } from "./hud";

describe("titleFor", () => {
  it("shows the pixel size once it is known", () => {
    expect(titleFor("foto.jpg", { w: 4000, h: 3000 })).toBe("foto.jpg (4000 × 3000) — Vislo");
  });

  it("omits the size while it is still unknown", () => {
    expect(titleFor("foto.jpg", null)).toBe("foto.jpg — Vislo");
  });

  it("keeps unicode file names intact", () => {
    expect(titleFor("写真 ☃.png", null)).toBe("写真 ☃.png — Vislo");
  });
});

describe("auto-hide", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A page where `busy` says which selector currently matches (a hovered bar, a focused button). */
  function bar() {
    const page = { busy: "", idle: false };
    const app = {
      querySelector: (selector: string) => {
        const hit = page.busy !== "" && selector.includes(page.busy);
        return selector === ".hud" ? { matches: (s: string) => page.busy !== "" && s === ":hover" && page.busy === ".hud:hover" } : hit ? {} : null;
      },
      classList: { add: () => (page.idle = true), remove: () => (page.idle = false) },
    } as unknown as HTMLElement;
    return { hud: new Hud(app), page };
  }

  it("hides the controls after two seconds without input", () => {
    const { hud, page } = bar();
    hud.touch(true);
    vi.advanceTimersByTime(1999);
    expect(page.idle).toBe(false);
    vi.advanceTimersByTime(1);
    expect(page.idle).toBe(true);
  });

  it.each([".hud:hover", ":focus-visible"])("keeps them while %s matches, and hides them after", (busy) => {
    const { hud, page } = bar();
    page.busy = busy;
    hud.touch(true);
    vi.advanceTimersByTime(10_000);
    expect(page.idle).toBe(false);
    page.busy = "";
    vi.advanceTimersByTime(2000);
    expect(page.idle).toBe(true);
  });
});
