import { clampSize, GALLERY_MAX, GALLERY_MIN, GALLERY_STEP, type GalleryKey, moveIndex, thumbPx } from "./gallery-layout";
import { FocusReturn } from "./focus-return";
import { ownsKey } from "./key-target";
import { loadThumb, ThumbQueue } from "./thumb";

export interface GalleryHost {
  files(): readonly string[];
  position(): number;
  /** The user picked a picture: show it. */
  pick(index: number): void;
  /** The size or shape was changed: remember it. */
  save(size: number, square: boolean): void;
}

/** Thumbnail requests in flight: enough to keep every backend worker busy, few enough that none is ever shed. */
const IN_FLIGHT = 8;

const KEYS = new Set<string>(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);
const basename = (p: string) => p.slice(Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")) + 1);

/**
 * Every picture of the folder as a grid of thumbnails. Cells are plain buttons whose images load lazily as they
 * scroll into view, so a folder of thousands costs one DOM node each and a request only for what is on screen.
 * Requests go through a small queue, in the order cells appear, rather than all at once.
 */
export class Gallery {
  private cells: HTMLButtonElement[] = [];
  private built: readonly string[] | null = null;
  private size = 200;
  private square = true;
  private bucket = 0;
  /** Bucket each cell's image was last pointed at; a cell is loaded at most once per bucket. */
  private loadedAt = new Map<number, number>();
  private readonly queue = new ThumbQueue<number>(IN_FLIGHT);
  private readonly seen = new IntersectionObserver((entries) => this.onSeen(entries), { rootMargin: "25% 0px" });
  private readonly grid: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly crop: HTMLInputElement;
  private readonly focusReturn = new FocusReturn();

  constructor(
    private readonly root: HTMLElement,
    private readonly host: GalleryHost,
  ) {
    this.grid = root.querySelector<HTMLElement>(".g-grid")!;
    this.slider = root.querySelector<HTMLInputElement>("#g-size")!;
    this.crop = root.querySelector<HTMLInputElement>("#g-square")!;
    this.slider.min = String(GALLERY_MIN);
    this.slider.max = String(GALLERY_MAX);
    this.slider.step = String(GALLERY_STEP);
    this.slider.addEventListener("input", () => this.resize(Number(this.slider.value), false));
    this.slider.addEventListener("change", () => this.host.save(this.size, this.square));
    this.crop.addEventListener("change", () => {
      this.reshape(this.crop.checked);
      this.host.save(this.size, this.square);
    });
    this.grid.addEventListener("click", (e) => {
      const i = this.indexOf(e.target);
      if (i !== null) this.host.pick(i);
    });
    root.addEventListener("keydown", (e) => this.onKey(e));
    root.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey) return; // a plain wheel scrolls the grid
        e.preventDefault();
        this.resize(this.size + (e.deltaY < 0 ? GALLERY_STEP : -GALLERY_STEP), true);
      },
      { passive: false },
    );
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** The folder changed: the cells are rebuilt the next time the gallery opens. */
  invalidate(): void {
    this.built = null;
    if (this.visible) this.show();
  }

  /** Size and shape from the settings; they apply at once, whether or not the gallery is open. */
  configure(size: number, square: boolean): void {
    this.size = clampSize(size);
    this.square = square;
    this.slider.value = String(this.size);
    this.crop.checked = square;
    this.grid.style.setProperty("--g-size", `${this.size}px`);
    this.grid.classList.toggle("fit", !square);
    this.retarget();
  }

  toggle(): void {
    if (this.visible) this.close();
    else this.show();
  }

  show(): void {
    const files = this.host.files();
    if (!files.length) return;
    if (this.built !== files) this.build(files);
    if (!this.visible) this.focusReturn.save();
    this.root.hidden = false;
    const at = this.host.position();
    this.cells.forEach((c, i) => c.classList.toggle("active", i === at));
    this.focusCell(at, "center");
  }

  close(): void {
    if (!this.visible) return;
    const hadFocus = this.root.contains(document.activeElement);
    this.root.hidden = true;
    this.focusReturn.restore(hadFocus);
  }

  private build(files: readonly string[]): void {
    this.built = files;
    this.bucket = thumbPx(this.size, devicePixelRatio);
    this.seen.disconnect();
    this.queue.clear();
    this.loadedAt.clear();
    this.cells = files.map((path, i) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "g-cell";
      cell.dataset.i = String(i);
      cell.title = basename(path);
      cell.tabIndex = -1;
      const img = new Image();
      img.decoding = "async";
      img.draggable = false;
      img.alt = "";
      cell.append(img);
      return cell;
    });
    this.grid.replaceChildren(...this.cells);
    this.cells.forEach((c) => this.seen.observe(c));
  }

  private onSeen(entries: IntersectionObserverEntry[]): void {
    const files = this.built;
    if (!files) return;
    for (const e of entries) {
      const i = Number((e.target as HTMLElement).dataset.i);
      if (!e.isIntersecting) {
        this.queue.drop(i);
        continue;
      }
      if (this.loadedAt.get(i) === this.bucket) continue;
      const img = e.target.firstElementChild as HTMLImageElement;
      this.queue.want(i, (release) => {
        const bucket = this.bucket;
        this.loadedAt.set(i, bucket);
        loadThumb(img, files[i], bucket, () => {
          release();
          if (img.classList.contains("broken") && this.loadedAt.get(i) === bucket) this.loadedAt.delete(i);
          if (bucket !== this.bucket && this.built === files) {
            this.seen.unobserve(e.target); // resized while loading: a fresh entry asks again if it is still on screen
            this.seen.observe(e.target);
          }
        });
      });
    }
  }

  /** Another size bucket needs other thumbnails: the old ones stay up until the new ones replace them, and only
   * cells on screen ask (observing again reports every cell's current visibility). */
  private retarget(): void {
    const bucket = thumbPx(this.size, devicePixelRatio);
    if (!this.built || bucket === this.bucket) return;
    this.bucket = bucket;
    this.seen.disconnect();
    this.cells.forEach((c) => this.seen.observe(c));
  }

  private resize(px: number, persist: boolean): void {
    this.configure(px, this.square);
    if (persist) this.host.save(this.size, this.square);
  }

  private reshape(square: boolean): void {
    this.configure(this.size, square);
  }

  /** The picture whose thumbnail `t` belongs to, or null outside the grid. */
  pathAt(t: EventTarget | null): string | null {
    const i = this.visible ? this.indexOf(t) : null;
    return i === null ? null : (this.built?.[i] ?? null);
  }

  private indexOf(t: EventTarget | null): number | null {
    const cell = (t as HTMLElement | null)?.closest<HTMLElement>(".g-cell");
    return cell ? Number(cell.dataset.i) : null;
  }

  private columns(): number {
    return Math.max(1, getComputedStyle(this.grid).gridTemplateColumns.split(" ").length);
  }

  private focusCell(index: number, block: ScrollLogicalPosition): void {
    const cell = this.cells[index];
    if (!cell) return;
    cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block, inline: "nearest" });
  }

  private onKey(e: KeyboardEvent): void {
    if (ownsKey(e.target as HTMLElement | null, e.key)) return;
    if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
      this.resize(this.size + (e.key === "-" || e.key === "_" ? -GALLERY_STEP : GALLERY_STEP), true);
    } else if (KEYS.has(e.key)) {
      const from = this.indexOf(document.activeElement) ?? this.host.position();
      const rows = Math.max(1, Math.floor(this.grid.clientHeight / (this.size + 8)));
      this.focusCell(moveIndex(from, e.key as GalleryKey, this.columns(), this.cells.length, rows), "nearest");
    } else return;
    e.preventDefault();
  }
}
