import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (name: string) => `vislo://localhost/${name}`, invoke: vi.fn() }));
import { fallbackSrc, firstSrc, loadThumb, ThumbQueue } from "./thumb";

class FakeClassList {
  private names = new Set<string>();
  add(...names: string[]) {
    for (const name of names) this.names.add(name);
  }
  remove(...names: string[]) {
    for (const name of names) this.names.delete(name);
  }
  contains(name: string) {
    return this.names.has(name);
  }
}

class FakeImage {
  readonly classList = new FakeClassList();
  readonly history: string[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private current = "";
  get src() {
    return this.current;
  }
  set src(value: string) {
    this.current = value;
    this.history.push(value);
  }
  asImage() {
    return this as unknown as HTMLImageElement;
  }
}

describe("thumbnail sources", () => {
  it("skips the thumbnailer for native formats it cannot decode", () => {
    expect(firstSrc("C:/a.avif", 192)).toContain("/o?");
    expect(firstSrc("C:/a.svg", 192)).toContain("/o?");
    expect(firstSrc("C:/a.jpg", 192)).toContain("/t?");
    expect(firstSrc("C:/a.cr2", 192)).toContain("/t?");
  });

  it("falls back to the file only where the webview can decode it", () => {
    expect(fallbackSrc("C:/a.jpg")).toContain("/o?");
    // A RAW, PSD or HEIC that failed the thumbnailer fails the converter too: no doomed full-size decode.
    for (const f of ["C:/a.cr2", "C:/a.psd", "C:/a.heic", "C:/a.tif"]) expect(fallbackSrc(f)).toBeNull();
  });
});

describe("loadThumb", () => {
  it("retries a failed thumbnail once with a cache-busting marker before falling back", () => {
    const img = new FakeImage();
    const settled = vi.fn();
    loadThumb(img.asImage(), "C:/a.jpg", 192, settled);
    const first = img.src;
    expect(first).toContain("/t?");

    img.onerror?.();
    expect(img.history).toHaveLength(2);
    expect(img.src).toBe(`${first}&retry=1`);
    expect(img.src).toContain("/t?");
    expect(settled).not.toHaveBeenCalled();
    expect(img.classList.contains("broken")).toBe(false);

    img.onerror?.();
    expect(img.src).toContain("/o?");
    expect(img.history).toHaveLength(3);
    expect(settled).not.toHaveBeenCalled();

    img.onerror?.();
    expect(img.classList.contains("broken")).toBe(true);
    expect(img.classList.contains("loaded")).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(img.history).toHaveLength(3);
  });

  it("marks a native thumbnail loaded after its retry succeeds", () => {
    const img = new FakeImage();
    const settled = vi.fn();
    loadThumb(img.asImage(), "C:/a.jpg", 192, settled);
    img.onerror?.();
    img.onload?.();
    expect(img.classList.contains("loaded")).toBe(true);
    expect(img.classList.contains("broken")).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("retries a non-native thumbnail once and marks it broken without requesting the original", () => {
    const img = new FakeImage();
    const settled = vi.fn();
    loadThumb(img.asImage(), "C:/a.cr2", 192, settled);
    const first = img.src;
    img.onerror?.();
    expect(img.src).toBe(`${first}&retry=1`);
    img.onerror?.();
    expect(img.classList.contains("broken")).toBe(true);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(img.history).toHaveLength(2);
    expect(img.history.every((src) => src.includes("/t?"))).toBe(true);
  });

  it("does not retry page-copy formats that already load the original", () => {
    for (const path of ["C:/a.avif", "C:/a.svg"]) {
      const img = new FakeImage();
      const settled = vi.fn();
      loadThumb(img.asImage(), path, 192, settled);
      expect(img.src).toContain("/o?");
      img.onerror?.();
      expect(img.classList.contains("broken")).toBe(true);
      expect(settled).toHaveBeenCalledTimes(1);
      expect(img.history).toHaveLength(1);
      expect(img.history[0]).toContain("/o?");
    }
  });
});

describe("ThumbQueue", () => {
  it("never has more than `limit` requests in flight and starts the rest in arrival order", () => {
    const q = new ThumbQueue<number>(2);
    const started: number[] = [];
    for (let i = 0; i < 5; i++) q.want(i, () => started.push(i));
    expect(started).toEqual([0, 1]);
    expect([q.inFlight, q.pending]).toEqual([2, 3]);
    q.done(1);
    expect(started).toEqual([0, 1, 2]);
    q.done(0);
    q.done(2);
    expect(started).toEqual([0, 1, 2, 3, 4]);
  });

  it("drops a key that left the screen before its turn", () => {
    const q = new ThumbQueue<number>(1);
    const started: number[] = [];
    for (let i = 0; i < 3; i++) q.want(i, () => started.push(i));
    q.drop(1);
    q.done(0);
    expect(started).toEqual([0, 2]);
  });

  it("ignores repeated wants, stray dones and dones after a clear", () => {
    const q = new ThumbQueue<number>(1);
    const started: number[] = [];
    q.want(7, () => started.push(7));
    q.want(7, () => started.push(-1));
    q.done(99);
    q.want(8, () => started.push(8));
    expect(started).toEqual([7]);
    q.clear();
    q.done(7);
    expect([q.inFlight, q.pending, started.length]).toEqual([0, 0, 1]);
    q.want(9, () => started.push(9));
    expect(started).toEqual([7, 9]);
  });

  it("a request from before clear() settling late does not free a new request's slot", () => {
    const q = new ThumbQueue<number>(2);
    const old: Array<() => void> = [];
    q.want(0, (release) => old.push(release)); // folder A
    q.want(1, (release) => old.push(release));
    q.clear(); // folder B opens; A's requests are still in flight in the webview
    const started: number[] = [];
    for (let i = 0; i < 3; i++) q.want(i, () => started.push(i));
    expect([q.inFlight, started]).toEqual([2, [0, 1]]);
    old[0]!(); // A's index 0 finishes
    expect([q.inFlight, started]).toEqual([2, [0, 1]]); // B's 0 is still loading: no third request
  });
});
