import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_WAIT_MS, Slideshow } from "./slideshow";

/** A folder of `len` pictures that each take `loadMs` to come up; `seen` lists what was on screen, and when. */
function show(len: number, loadMs: (index: number) => number) {
  let requested = 0;
  let latest = 0;
  const seen: { index: number; at: number }[] = [];
  const started = Date.now();
  const request = (index: number): Promise<void> => {
    requested = index;
    const mine = ++latest; // as in the viewer, a newer request supersedes one still loading
    const up = () => {
      if (mine === latest) seen.push({ index, at: Date.now() - started });
    };
    const ms = loadMs(index);
    if (ms > 0) return new Promise((resolve) => void (ms < Infinity && setTimeout(() => resolve(up()), ms)));
    up();
    return Promise.resolve();
  };
  const slideshow = new Slideshow({
    displayMs: () => 1000,
    fadeMs: () => 200,
    advance: () => (len < 2 ? null : request((requested + 1) % len)),
    changed: () => undefined,
  });
  return { slideshow, request, seen, order: () => seen.map((s) => s.index) };
}

describe("Slideshow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps the usual pace while pictures are ready in time", async () => {
    const { slideshow, seen } = show(4, () => 0);
    slideshow.start();
    await vi.advanceTimersByTimeAsync(3500);
    expect(seen).toEqual([{ index: 1, at: 1000 }, { index: 2, at: 2200 }, { index: 3, at: 3400 }]);
  });

  it("shows every picture, for its full time, when loading takes longer than the display time", async () => {
    const { slideshow, seen } = show(5, () => 3000);
    slideshow.start();
    await vi.advanceTimersByTimeAsync(17_000);
    expect(seen.map((s) => s.index)).toEqual([1, 2, 3, 4]);
    expect(seen[1].at - seen[0].at).toBe(1200 + 3000);
  });

  it("gives a picture the user jumped to its full time once it is up", async () => {
    const { slideshow, request, order } = show(9, (i) => (i === 5 ? 2500 : 0));
    slideshow.start();
    await vi.advanceTimersByTimeAsync(500);
    slideshow.restart(request(5));
    await vi.advanceTimersByTimeAsync(3400);
    expect(order()).toEqual([5]);
    await vi.advanceTimersByTimeAsync(200);
    expect(order()).toEqual([5, 6]);
  });

  it("moves on from a picture that never arrives", async () => {
    const { slideshow, order } = show(4, (i) => (i === 1 ? Infinity : 0));
    slideshow.start();
    await vi.advanceTimersByTimeAsync(1000 + MAX_WAIT_MS - 1);
    expect(order()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(order()).toEqual([2]);
  });

  it("stays stopped when the picture it was waiting for comes up afterwards", async () => {
    const { slideshow, order } = show(4, () => 3000);
    slideshow.start();
    await vi.advanceTimersByTimeAsync(1500);
    slideshow.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(order()).toEqual([1]);
    expect(slideshow.running).toBe(false);
  });

  it("ends when there is nowhere to go", async () => {
    const { slideshow } = show(1, () => 0);
    slideshow.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(slideshow.running).toBe(false);
  });
});
