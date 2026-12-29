import { srcFor, thumbSrc } from "./api";
import { isNative, isPageCopy } from "./formats";

/** What a thumbnail request should load first: the backend has no decoder for some native formats (AVIF, SVG), so
 * asking it would only cost a failed round trip before the webview draws the file itself. */
export const firstSrc = (path: string, size: number): string => (isPageCopy(path) ? srcFor(path) : thumbSrc(path, size));

/** What to load after a thumbnail failed: the webview can still decode a native file, but for any other format the
 * converter runs the same decoder that just failed, so retrying would only repeat the error at full size. */
export const fallbackSrc = (path: string): string | null => (isNative(path) ? srcFor(path) : null);

/**
 * Points `img` at the thumbnail of `path`. `.loaded` fades it in; a file nothing can draw marks the image `.broken`
 * so its cell shows a placeholder instead of an empty slot. `settled` runs once, after the final load or failure.
 */
export function loadThumb(img: HTMLImageElement, path: string, size: number, settled?: () => void): void {
  img.classList.remove("broken"); // `.loaded` stays: a resized cell keeps its old picture until the new one is in
  const first = firstSrc(path, size);
  // A shed thumbnail request is cheap to retry; only page-copy formats start at /o and must not be retried as /t.
  const retry = isPageCopy(path) ? null : `${first}${first.includes("?") ? "&" : "?"}retry=1`;
  const fallback = fallbackSrc(path);
  let retried = false;
  let fellBack = false;
  let done = false;
  const settle = (broken: boolean) => {
    if (done) return;
    done = true;
    img.classList.add(broken ? "broken" : "loaded");
    settled?.();
  };
  img.onload = () => settle(false);
  img.onerror = () => {
    if (retry && !retried) {
      retried = true;
      img.src = retry;
      return;
    }
    if (fallback && fallback !== first && !fellBack) {
      fellBack = true;
      img.src = fallback;
      return;
    }
    settle(true);
  };
  img.src = first;
}

/**
 * Keeps the number of thumbnail requests in flight small. The backend's worker pool serves the newest request first
 * and sheds the oldest once its backlog overflows, so a gallery that asked for every cell near the viewport at once
 * (hundreds) had the cells on screen shed, then fall back to a full-size decode or stay empty. Here, cells start in
 * the order they became visible, and a cell scrolled away before its turn is dropped without costing a decode.
 */
export class ThumbQueue<K> {
  private readonly waiting = new Map<K, (release: () => void) => void>(); // insertion order is arrival order
  private readonly running = new Map<K, number>(); // key -> generation it started in
  private generation = 0;

  constructor(private readonly limit: number) {}

  /** `start` runs now or once a slot frees up; it must lead to exactly one `release()` (or `done(key)`). */
  want(key: K, start: (release: () => void) => void): void {
    if (this.running.has(key) || this.waiting.has(key)) return;
    this.waiting.set(key, start);
    this.pump();
  }

  /** The key is no longer wanted: forget it unless it already started. */
  drop(key: K): void {
    this.waiting.delete(key);
  }

  done(key: K): void {
    const gen = this.running.get(key);
    if (gen !== undefined) this.release(key, gen);
  }

  /** Forget everything, including the requests in flight (their `release` becomes a no-op). */
  clear(): void {
    this.waiting.clear();
    this.running.clear();
    this.generation++;
  }

  get inFlight(): number {
    return this.running.size;
  }

  get pending(): number {
    return this.waiting.size;
  }

  // A request from before clear() settling late must not free the slot of a new request with the same key.
  private release(key: K, gen: number): void {
    if (this.running.get(key) !== gen) return;
    this.running.delete(key);
    this.pump();
  }

  private pump(): void {
    for (const [key, start] of this.waiting) {
      if (this.running.size >= this.limit) break;
      this.waiting.delete(key);
      const gen = this.generation;
      this.running.set(key, gen);
      start(() => this.release(key, gen));
    }
  }
}
