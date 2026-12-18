import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Slide } from "./slide";

vi.mock("./api", () => ({ fitSrc: (path: string, w: number, h: number) => `fit:${path}:${w}x${h}` }));

let resolveDecode: () => void = () => {};
class FakeImage {
  decoding = "";
  src = "";
  decode() {
    return new Promise<void>((resolve) => (resolveDecode = resolve));
  }
}

function fakeSlide() {
  return {
    sharpKey: "",
    sharpBox: () => ({ w: 100, h: 100 }),
    setSharp: vi.fn(),
  } as unknown as Slide & { setSharp: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("window", {
    devicePixelRatio: 1,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

import { Sharpener } from "./sharp";

describe("Sharpener", () => {
  it("ignores a decode that finishes after the setting was turned off", async () => {
    const sharpener = new Sharpener();
    const slide = fakeSlide();
    sharpener.schedule(slide, "/p.jpg", () => true);
    await vi.advanceTimersByTimeAsync(160);
    sharpener.cancel(); // disabling sharp downscaling invalidates the in-flight decode
    resolveDecode();
    await Promise.resolve();
    await Promise.resolve();
    expect(slide.setSharp).not.toHaveBeenCalled();
  });

  it("swaps the sharp variant in when the decode finishes while still current", async () => {
    const sharpener = new Sharpener();
    const slide = fakeSlide();
    sharpener.schedule(slide, "/p.jpg", () => true);
    await vi.advanceTimersByTimeAsync(160);
    resolveDecode();
    await Promise.resolve();
    await Promise.resolve();
    expect(slide.setSharp).toHaveBeenCalledTimes(1);
  });
});
