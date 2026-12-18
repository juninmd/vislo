import { srcFor } from "./api";
import { takePreloaded } from "./boot";

export interface Loaded {
  img: HTMLImageElement;
  ready: Promise<boolean>;
  /** True once `ready` settled, so a caller can tell a decoded picture from one still in flight. */
  settled: boolean;
}

/** Decoded-image cache keyed by album index; decoding happens off the main thread. */
export class ImageCache {
  private entries = new Map<number, Loaded>();

  constructor(
    private readonly pathOf: (index: number) => string,
    private readonly stampOf: (index: number) => string | undefined = () => undefined,
  ) {}

  get(index: number): Loaded {
    let entry = this.entries.get(index);
    if (!entry) {
      const src = srcFor(this.pathOf(index), this.stampOf(index));
      const early = takePreloaded(src); // started before the page even asked for this folder
      const img = early?.img ?? new Image();
      if (!early) {
        img.decoding = "async";
        img.draggable = false;
        img.src = src;
      }
      const loaded: Loaded = {
        img,
        ready: Promise.resolve(false),
        settled: false,
      };
      loaded.ready = (early?.ready ?? img.decode())
        .then(
          () => true,
          () => false,
        )
        .then((ok) => {
          loaded.settled = true;
          // A failed decode can be transient (file still being written, a share reconnecting):
          // drop it so the next visit retries instead of replaying the error while in the window.
          if (!ok && this.entries.get(index) === loaded) {
            img.src = "";
            this.entries.delete(index);
          }
          return ok;
        });
      entry = loaded;
      this.entries.set(index, loaded);
    }
    return entry;
  }

  /** Decoded size in bytes (RGBA) of an entry already loaded, `undefined` while unknown. */
  bytes(index: number): number | undefined {
    const img = this.entries.get(index)?.img;
    return img && img.naturalWidth ? img.naturalWidth * img.naturalHeight * 4 : undefined;
  }

  /** Starts decoding in the background without waiting. */
  prefetch(index: number): void {
    void this.get(index).ready;
  }

  /** Drops every entry outside `keep` so memory stays bounded on huge folders. */
  retain(keep: Iterable<number>): void {
    const set = new Set(keep);
    for (const [index, { img }] of this.entries) {
      if (!set.has(index)) {
        // An image still on stage (current or animating out) must keep painting; without the
        // cache reference it is collected as soon as the slide leaves the DOM.
        if (!img.isConnected) img.src = "";
        this.entries.delete(index);
      }
    }
  }

  clear(): void {
    this.retain([]);
  }
}
