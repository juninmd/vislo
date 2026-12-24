import { watchPressed } from "./a11y";
import { appear, bump, settle } from "./anim";
import { previewSrc, type Album, type Settings, setSettings, type WheelMode } from "./api";
import { boot as bootData, prefetchPreview, takeReadyPreview } from "./boot";
import { ImageCache, type Loaded } from "./cache";
import { type Command, Commands } from "./commands";
import { ContextMenu } from "./context-menu";
import * as chrome from "./chrome";
import { Filmstrip } from "./filmstrip";
import { relocate } from "./folder-sync";
import { Gallery } from "./gallery";
import { mergeGallerySettings } from "./gallery-save";
import { isJpeg, isNative, isStill, isVector } from "./formats";
import { HoverPreview } from "./hover";
import { onLanguageChange, t } from "./i18n";
import { InfoPanel } from "./info";
import { Hud, titleFor } from "./hud";
import { bindButtons, bindInput, type Controller } from "./input";
import { menuItems } from "./menu-items";
import { type Dir, jumpIndex, preloadWindow, stepIndex } from "./nav";
import { withinBudget } from "./cache-budget";
import { Sharpener } from "./sharp";
import { ShortcutHelp } from "./shortcut-help";
import { Slide } from "./slide";
import { Slideshow } from "./slideshow";
import { canSlideshow, nextSlide, Shuffle } from "./slideshow-logic";
import { loadPreview, slideshowFullscreen, type Transition, Transitioner } from "./transitions";
import { ZoomControls } from "./zoom-controls";
import type { Box } from "./zoom";

export type { Album };

const PREVIEW_DELAY_MS = 70; // decode slower than this and the embedded preview is shown first
const basename = (p: string) => p.slice(Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")) + 1);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Viewer implements Controller {
  readonly stage: HTMLElement;
  private album: Album | null = null;
  private cache = new ImageCache(() => "");
  private index = 0; // shown
  private target = 0; // requested; runs ahead of `index` while a decode is pending
  private seq = 0;
  private maximizedTimer = 0;
  private dir: Dir = 1;
  private current: Slide | null = null;
  private transitions = new Transitioner();
  private firstShow = true;
  private hud: Hud;
  private sharpener = new Sharpener();
  private strip: Filmstrip;
  private gallery: Gallery;
  private hover: HoverPreview;
  private info: InfoPanel;
  private slideshow: Slideshow;
  private shuffle = new Shuffle();
  private zoom: ZoomControls;
  private commands: Commands;
  private menu: ContextMenu;
  private help: ShortcutHelp;

  constructor(
    private readonly app: HTMLElement,
    private settings: Settings,
    open: (path: string) => Promise<void>,
  ) {
    this.stage = this.q("#stage");
    this.hud = new Hud(app);
    this.zoom = new ZoomControls(() => this.current, this.hud);
    this.commands = new Commands({ path: () => this.album?.files[this.index] ?? null, notify: (t, ok) => this.notify(t, ok) }, open);
    this.menu = new ContextMenu(this.q("#ctxmenu"));
    this.help = new ShortcutHelp(this.q("#keys"));
    this.strip = new Filmstrip(this.q("#strip"), {
      select: (i) => this.jumpTo(i),
      step: (d) => this.go(d),
      hover: (i, rect) => this.onHover(i, rect),
    });
    this.gallery = new Gallery(this.q("#gallery"), {
      files: () => this.album?.files ?? [],
      position: () => this.index,
      pick: (i) => {
        this.gallery.close();
        this.jumpTo(i);
      },
      save: (size, square) => this.saveGallery(size, square),
    });
    this.hover = new HoverPreview(this.q("#hover"));
    this.info = new InfoPanel(this.q("#info"), (path) =>
      path === this.album?.files[this.index] ? (this.current?.pixels() ?? null) : null,
    );
    const fullscreen = slideshowFullscreen();
    this.slideshow = new Slideshow({
      displayMs: () => this.settings.slideshow_display_ms,
      fadeMs: () => this.settings.slideshow_fade_ms,
      advance: (ms) => this.advance(ms),
      changed: (running) => {
        this.app.classList.toggle("slideshow", running);
        this.hud.announce(!running);
        fullscreen(running);
        this.shuffle = new Shuffle(); // every show has an order of its own
        if (running) this.warm(this.index);
      },
    });
    new ResizeObserver(() => {
      this.current?.layout(this.stageBox());
      this.scheduleSharp();
      this.syncMaximized();
    }).observe(this.stage);
    this.syncMaximized();
    onLanguageChange(() => {
      this.syncMaximized();
      const path = this.album?.files[this.index];
      if (path) this.info.refresh(path);
    });
    bindButtons(app, this);
    bindInput(this);
    watchPressed(app);
    this.applySettings(settings);
  }

  private q = <T extends HTMLElement>(sel: string): T => this.app.querySelector<T>(sel)!;

  wheelMode = (): WheelMode => this.settings.wheel;
  slide = (): Slide | null => this.current;
  pointerDown = (): void => {
    this.slideshow.stop();
    this.q("#panel").classList.remove("show"); // clicking the picture dismisses the settings
  };

  async load(album: Album): Promise<void> {
    this.slideshow.stop();
    this.cache.clear();
    this.adopt(album);
    await this.show(album.index, 1, this.firstShow ? { kind: "none" } : { kind: "slide" });
  }

  /**
   * Re-lists the folder under the picture on screen (files added or removed elsewhere). The listing
   * was asked for before any navigation made while it ran, so positions are found again by path.
   */
  refresh(album: Album): void {
    const shown = this.index;
    const oldStamp = this.album?.file_stamps?.[shown];
    const { index, wanted } = relocate(this.album?.files ?? [], album, shown, this.target);
    const rewritten = oldStamp !== undefined && album.file_stamps?.[index] !== oldStamp;
    if (this.target !== this.index) this.seq++; // a decode in flight holds a position in the old list
    this.adopt({ ...album, index });
    if (wanted >= 0) {
      this.target = wanted;
      void this.show(wanted, wanted > index ? 1 : -1, { kind: "slide" });
      return;
    }
    if (rewritten) {
      void this.show(index, 1, { kind: "none" }); // the displayed file was overwritten in place
      return;
    }
    this.updateHud(this.album!, index);
    this.warm(index);
  }

  /** Called when the window is hidden to the tray: drop the pictures, reveal afresh on the next open. */
  park(): void {
    this.seq++; // a decode still in flight must not repaint or reopen the window
    this.slideshow.stop();
    this.cache.clear();
    this.clear();
    this.firstShow = true;
  }

  /** Takes the picture and everything about it off the page. */
  private clear(): void {
    this.stage.replaceChildren();
    this.current = this.album = null;
    this.gallery.close();
    this.info.close();
    this.strip.build([], 0);
    this.hud.clearPicture();
  }

  /** The last picture of the folder was deleted: back to the opening screen instead of showing a file that is gone. */
  gone(): void {
    this.seq++;
    this.slideshow.stop();
    this.cache.clear();
    this.clear();
    void chrome.setTitle("Vislo");
    this.showEmpty();
  }

  /** The settings as the page last saved them: the settings panel starts from these, never from a stale copy. */
  currentSettings = (): Settings => this.settings;

  private saveGallery(size: number, square: boolean): void {
    setSettings({ ...this.settings, gallery_size: size, gallery_square: square }).then(
      (saved) => (this.settings = mergeGallerySettings(this.settings, saved)),
      (err) => this.notify(String(err)),
    );
  }

  files = (): readonly string[] => this.album?.files ?? [];
  stamps = (): readonly string[] => this.album?.file_stamps ?? [];
  position = (): number => this.index;

  private adopt(album: Album): void {
    this.album = album;
    this.cache = new ImageCache((i) => album.files[i], (i) => album.file_stamps?.[i]);
    this.index = this.target = album.index;
    this.app.classList.remove("empty");
    this.app.classList.toggle("single", album.files.length < 2);
    this.strip.build(album.files, album.index);
    this.gallery.invalidate();
  }

  showEmpty = (): void => this.app.classList.add("empty");
  notify = (text: string, ok = false): void => this.hud.toast(text, ok);

  applySettings(s: Settings): void {
    this.settings = s;
    for (const bg of ["dark", "black", "transparent"]) this.app.classList.toggle(`bg-${bg}`, s.background === bg);
    this.strip.set3d(s.filmstrip_3d);
    this.gallery.configure(s.gallery_size, s.gallery_square);
    if (s.sharp_downscale) this.scheduleSharp();
    else this.current?.clearSharp();
    this.touch();
  }

  go(step: number): void {
    if (!this.album) return;
    const next = (Math.abs(step) > 1 ? jumpIndex : stepIndex)(this.target, step, this.album.files.length);
    if (next === null) {
      if (this.current) bump(this.current.el, step > 0 ? -1 : 1);
      return;
    }
    this.slideshow.restart();
    this.target = next;
    void this.show(next, step > 0 ? 1 : -1, { kind: "slide" });
  }

  jump(where: "first" | "last"): void {
    if (this.album) this.jumpTo(where === "first" ? 0 : this.album.files.length - 1);
  }

  private jumpTo(index: number): void {
    if (!this.album || index === this.target) return;
    this.slideshow.restart();
    const dir: Dir = index > this.target ? 1 : -1;
    this.target = index;
    void this.show(index, dir, { kind: "slide" });
  }

  private advance(fadeMs: number): boolean {
    const next = this.nextInShow();
    if (next === null) return false;
    this.target = next;
    void this.show(next, 1, { kind: "fade", ms: fadeMs });
    return true;
  }

  private async show(index: number, dir: Dir, t: Transition): Promise<void> {
    const album = this.album;
    if (!album) return;
    const seq = ++this.seq;
    this.dir = dir;
    const path = album.files[index];
    const loaded = this.cache.get(index);
    const wantsPreview = this.settings.embedded_preview && (isJpeg(path) || !isNative(path));
    // A stand-in that is already decoded goes up at once; otherwise its request starts now, in
    // parallel with the wait below, so its own latency never adds to the wait for the picture.
    const ready = wantsPreview && !loaded.settled ? takeReadyPreview(previewSrc(path)) : null;
    const fetching = !ready && wantsPreview && !loaded.settled ? loadPreview(path) : null;
    const quick = await Promise.race([loaded.ready, sleep(this.firstShow || ready ? 0 : PREVIEW_DELAY_MS).then(() => false)]);
    if (seq !== this.seq) return; // a newer request superseded this one while decoding

    let placeholder = ready;
    if (!quick && fetching) placeholder = await Promise.race([fetching, loaded.ready.then(() => null)]);
    if (seq !== this.seq) return;

    const slide = new Slide();
    if (placeholder) {
      slide.setPreview(placeholder);
      this.present(slide, index, t);
      await this.reveal(slide);
      const ok = await loaded.ready;
      if (seq !== this.seq) return;
      this.fill(slide, loaded, ok, path);
      return;
    }
    this.fill(slide, loaded, quick || (await loaded.ready), path);
    if (seq !== this.seq) return;
    this.present(slide, index, t);
    await this.reveal(slide);
  }

  private fill(slide: Slide, loaded: Loaded, ok: boolean, path: string): void {
    if (ok) {
      loaded.img.alt = basename(path);
      slide.setImage(loaded.img, isVector(path));
    } else slide.setError(t("msg.invalidImage", { name: basename(path) }));
    slide.layout(this.stageBox());
    if (slide === this.current) {
      this.updateHud(this.album!, this.index); // the size is only known now
      this.scheduleSharp();
      this.info.sized(path);
    }
  }

  private present(slide: Slide, index: number, t: Transition): void {
    const album = this.album!;
    this.transitions.swap(this.stage, slide, this.current, t, this.dir);
    this.current = slide;
    this.index = index;
    this.hud.hideZoom();
    slide.layout(this.stageBox());
    this.updateHud(album, index);
    this.strip.setActive(index, t.kind !== "none");
    this.info.refresh(album.files[index]);
    this.cache.retain(this.preload(index));
    if (!this.firstShow) this.warm(index); // the very first window is shown before neighbours compete for decoders
    this.scheduleSharp();
  }

  /** Shows the hidden window once, sized to the first picture (known from its header if need be). */
  private async reveal(slide: Slide): Promise<void> {
    if (!this.firstShow) return;
    this.firstShow = false;
    const dpr = window.devicePixelRatio || 1;
    const size = this.album?.size;
    const natural = slide.natural() ?? (size ? { w: size[0] / dpr, h: size[1] / dpr } : null);
    const opening = bootData?.splash ? null : appear(slide.el); // parked on its first frame while the window is still hidden
    try {
      await chrome.showFitted(natural, this.settings.fullscreen_on_start);
    } finally {
      opening?.play();
    }
    this.warm(this.index);
  }

  private nextInShow(): number | null {
    const len = this.album?.files.length ?? 0;
    return this.settings.slideshow_shuffle ? this.shuffle.after(this.target, len) : nextSlide(this.target, len);
  }

  /** The neighbours worth keeping decoded, trimmed so huge pictures cannot exhaust memory. */
  private preload(index: number): number[] {
    return withinBudget(preloadWindow(index, this.album?.files.length ?? 0, this.dir), (i) => this.cache.bytes(i));
  }

  private warm(index: number): void {
    const files = this.album?.files ?? [];
    for (const i of this.preload(index)) this.cache.prefetch(i);
    // Shuffled, or back to the first after the last: the next picture of a show need not be a neighbour.
    const upcoming = this.slideshow.running ? this.nextInShow() : null;
    if (upcoming !== null) this.cache.prefetch(upcoming);
    if (!this.settings.embedded_preview) return;
    // The stand-ins of the next and previous pictures are cheap to prepare and save the wait a step
    // otherwise has while the full picture decodes.
    for (const i of [index + 1, index - 1]) {
      const path = files[i];
      if (path && (isJpeg(path) || !isNative(path))) prefetchPreview(path);
    }
  }

  private updateHud(album: Album, index: number): void {
    const name = basename(album.files[index]);
    const px = this.current?.pixels() ?? null;
    this.hud.setPicture(name, index, album.files.length, px);
    void chrome.setTitle(titleFor(name, px));
  }

  /** Mirrors the real window state (button, double-click, Win+Up, snapping) so the bar shows maximize or restore. */
  private syncMaximized(): void {
    if (!this.app.classList.contains("frameless")) return;
    clearTimeout(this.maximizedTimer);
    this.maximizedTimer = window.setTimeout(() => {
      void Promise.all([chrome.isMaximized(), chrome.isFullscreen()]).then(([maximized, fullscreen]) => {
        const on = maximized || fullscreen; // fullscreen reads as maximized: the button leaves it
        this.app.classList.toggle("maximized", on);
        const btn = this.q("#btn-max");
        const label = t(on ? "hud.restore" : "hud.maximize");
        btn.title = `${label} (${t("hud.barHint")})`;
        btn.setAttribute("aria-label", label);
      });
    }, 80);
  }

  private stageBox(): Box {
    return { w: this.stage.clientWidth, h: this.stage.clientHeight };
  }

  zoomBy = (factor: number, cx = 0, cy = 0): void => this.zoom.zoomBy(factor, cx, cy);
  zoomStep = (dir: 1 | -1, repeat: boolean): void => this.zoom.step(dir, repeat);
  zoomFit = (): void => this.zoom.fit();
  toggleActual = (cx: number, cy: number): void => this.zoom.toggleActual(cx, cy);
  rotate = (dir: 1 | -1): void => this.zoom.rotate(dir);
  command = (command: Command, path?: string): void => void this.commands.run(command, path);
  showMenu = (x: number, y: number, target: EventTarget | null): void =>
    this.menu.show(x, y, menuItems(this, this.album !== null, this.gallery.pathAt(target) ?? undefined));

  private scheduleSharp(): void {
    const slide = this.current;
    const path = this.album?.files[this.index];
    if (!slide || !path || !this.settings.sharp_downscale || !isStill(path)) return this.sharpener.cancel();
    this.sharpener.schedule(slide, path, (s) => s === this.current);
  }

  private onHover(index: number | null, rect?: DOMRect): void {
    const path = index === null ? undefined : this.album?.files[index];
    if (!this.settings.hover_preview || !path || !rect) this.hover.hide();
    else this.hover.show(path, rect);
  }

  /**
   * Nothing but the picture is visible in a slideshow, so asking for a panel ends it. True when the panel was already
   * open underneath: it is back on screen now and must not be toggled away.
   */
  private leaveShow(wasOpen: boolean): boolean {
    if (!this.slideshow.running) return false;
    this.slideshow.stop();
    return wasOpen;
  }

  toggleStrip(): void {
    if (!this.album || this.leaveShow(this.app.classList.contains("strip-on"))) return;
    const slide = this.current;
    const before = slide?.fit();
    const h0 = this.stage.clientHeight;
    this.app.classList.toggle("strip-on");
    this.hover.hide();
    if (!slide || !before || slide.view.scale !== 1 || slide.view.x !== 0 || slide.view.y !== 0) return;
    slide.layout(this.stageBox()); // the stage just changed height: re-fit now and ease from the old pose
    const after = slide.fit();
    if (after) settle(slide.el, (h0 - this.stage.clientHeight) / 2, before.w / after.w);
  }

  galleryOpen = (): boolean => this.gallery.visible;
  /** A file opened from outside is what the user wants to see, not the grid it would hide behind. */
  closeGallery(): void {
    if (!this.gallery.visible) return;
    this.gallery.close();
    const path = this.album?.files[this.index];
    if (path) this.info.refresh(path); // the grid's menu may have left it on another picture
  }

  toggleGallery(): void {
    if (this.gallery.visible) return this.closeGallery();
    this.leaveShow(false);
    if (this.album) this.gallery.show();
  }

  toggleInfo(path?: string): void {
    if (!this.album || this.leaveShow(this.info.visible)) return;
    if (!this.info.visible && matchMedia("(max-width: 620px)").matches) this.q("#panel").classList.remove("show"); // both are full width there
    if (path) this.info.show(path);
    else this.info.toggle(this.album.files[this.index]);
  }
  toggleSlideshow(): void {
    this.gallery.close();
    if (!this.slideshow.running && !canSlideshow(this.album?.files.length ?? 0)) return this.notify(t("msg.needTwo"));
    this.slideshow.toggle();
  }
  toggleSettings(): void {
    if (this.leaveShow(this.q("#panel").classList.contains("show"))) return;
    const opening = this.q("#panel").classList.toggle("show");
    if (opening && matchMedia("(max-width: 620px)").matches) this.info.close();
  }
  showShortcuts(): void {
    this.leaveShow(false);
    this.help.show();
  }
  toggleFullscreen = (): void => void chrome.toggleFullscreen();
  closeWindow = (): void => void chrome.closeWindow();
  minimize = (): void => void chrome.minimizeWindow();
  toggleMaximized = (): void => void chrome.toggleMaximized(this.current?.natural() ?? null);
  dragWindow = (): void => void chrome.dragWindow();

  escape(): void {
    if (this.menu.open) return this.menu.hide();
    if (this.gallery.visible) return this.closeGallery();
    if (this.slideshow.running) return this.slideshow.stop(); // before the panels, which it hides
    void (async () => {
      const panel = this.q("#panel");
      if (panel.classList.contains("show")) panel.classList.remove("show");
      else if (this.info.visible) this.info.close();
      else await chrome.exitFullscreenOrClose();
    })();
  }

  touch = (): void => this.hud.touch(this.settings.autohide_controls);
}
