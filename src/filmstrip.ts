import { type Lane, lane2d, lane3d, PITCH, visibleRadius } from "./filmstrip-geometry";
import { WheelAccumulator } from "./nav";
import { loadThumb, ThumbQueue } from "./thumb";

const TAU_MS = 110; // smoothing time constant of the continuous position
const THUMB_PX = 192;
const IN_FLIGHT = 6; // leaves backend workers headroom for the main view's full-size and preview requests

export interface StripEvents {
  select(index: number): void;
  step(delta: number): void;
  hover(index: number | null, rect?: DOMRect): void;
}

/** What a cell is currently painted with, so a frame only touches the properties that move. */
interface Painted {
  transform: string;
  opacity: number;
  z: number;
}

/**
 * Bottom thumbnail strip. Its position is a continuous float that eases toward the active
 * image (constant-time easing), only on-screen cells exist in the DOM, and cells are laid out in 3D.
 */
export class Filmstrip {
  private files: string[] = [];
  private cells = new Map<number, HTMLButtonElement>();
  private keys = new Map<number, object>();
  private readonly queue = new ThumbQueue<object>(IN_FLIGHT);
  private painted = new WeakMap<HTMLButtonElement, Painted>();
  private pos = 0;
  private target = 0;
  private raf = 0;
  private last = 0;
  private lane: (d: number) => Lane = lane3d;
  private wheel = new WheelAccumulator(100);

  constructor(
    private readonly root: HTMLElement,
    events: StripEvents,
  ) {
    root.addEventListener("pointerdown", (e) => {
      const i = this.indexOf(e.target);
      if (i !== null) events.select(i);
    });
    root.addEventListener("pointerover", (e) => {
      const i = this.indexOf(e.target);
      if (i !== null && i !== this.target) events.hover(i, this.cells.get(i)?.getBoundingClientRect());
      else events.hover(null);
    });
    root.addEventListener("pointerleave", () => events.hover(null));
    root.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const steps = this.wheel.push(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY || e.deltaX);
        if (steps) events.step(Math.sign(steps));
      },
      { passive: false },
    );
    new ResizeObserver(() => this.render()).observe(root);
  }

  /** A closed strip has no width: nothing of it is on screen, so its position does not need easing. */
  private get visible(): boolean {
    return this.root.clientWidth > 0;
  }

  private indexOf(t: EventTarget | null): number | null {
    const cell = (t as HTMLElement | null)?.closest<HTMLElement>(".cell");
    return cell ? Number(cell.dataset.i) : null;
  }

  build(files: string[], active: number): void {
    this.files = files;
    this.stop();
    for (const c of this.cells.values()) c.remove();
    this.cells.clear();
    this.keys.clear();
    this.queue.clear();
    this.pos = this.target = active;
    this.render();
  }

  set3d(on: boolean): void {
    this.lane = on ? lane3d : lane2d;
    this.render();
  }

  setActive(index: number, animate: boolean): void {
    this.target = index;
    if (!animate || !this.visible) {
      this.stop();
      this.pos = index;
    }
    this.render();
    if (this.pos !== this.target && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.tick(t));
    }
  }

  private stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick(now: number): void {
    const dt = Math.min(50, Math.max(1, now - this.last));
    this.last = now;
    this.pos += (this.target - this.pos) * (1 - Math.exp(-dt / TAU_MS));
    if (Math.abs(this.target - this.pos) < 0.002) this.pos = this.target;
    this.render();
    this.raf = this.pos === this.target ? 0 : requestAnimationFrame((t) => this.tick(t));
  }

  private cell(i: number): HTMLButtonElement {
    let cell = this.cells.get(i);
    if (!cell) {
      const path = this.files[i];
      cell = document.createElement("button");
      cell.className = "cell";
      cell.dataset.i = String(i);
      cell.tabIndex = -1;
      const img = new Image();
      img.decoding = "async";
      img.draggable = false;
      img.alt = "";
      // A fresh key per created cell lets a recreated cell wait behind an old request still running for this index.
      const key = {};
      this.keys.set(i, key);
      this.queue.want(key, (release) => loadThumb(img, path, THUMB_PX, release));
      cell.append(img);
      this.root.append(cell);
      this.cells.set(i, cell);
    }
    return cell;
  }

  private render(): void {
    const width = this.root.clientWidth;
    if (!width || !this.files.length) return;
    const radius = visibleRadius(width, this.lane);
    const lo = Math.max(0, Math.floor(this.pos) - radius);
    const hi = Math.min(this.files.length - 1, Math.ceil(this.pos) + radius);
    // Cells leaving the strip drop their queued thumbnail; the queue still bounds the ones in flight.
    for (const [i, cell] of this.cells) {
      if (i < lo || i > hi) {
        const key = this.keys.get(i);
        if (key) this.queue.drop(key);
        this.keys.delete(i);
        cell.remove();
        this.cells.delete(i);
      }
    }
    for (let i = lo; i <= hi; i++) {
      const d = i - this.pos;
      const l = this.lane(d);
      const cell = this.cell(i);
      const transform = `translate3d(${l.x - PITCH / 2 + 4}px, 0, 0) rotateY(${l.rotateY}deg) scale(${l.scale})`;
      // Depth order follows the active cell, not the float position: it changes once per step, not per frame.
      const z = 1000 - Math.round(Math.abs(i - this.target) * 10);
      const seen = this.painted.get(cell);
      if (!seen || seen.transform !== transform) cell.style.transform = transform;
      if (!seen || seen.opacity !== l.opacity) cell.style.opacity = String(l.opacity);
      if (!seen || seen.z !== z) cell.style.zIndex = String(z);
      this.painted.set(cell, { transform, opacity: l.opacity, z });
      cell.classList.toggle("active", i === this.target);
    }
  }
}
