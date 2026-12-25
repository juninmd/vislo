import type { WheelMode } from "./api";
import type { Command } from "./commands";
import { ownsKey } from "./key-target";
import { WheelAccumulator } from "./nav";
import type { Slide } from "./slide";

/** Zoom per wheel pixel: one 100px mouse notch is about +22%. */
const WHEEL_ZOOM = 0.002;

/** On/off keys act once per press: a held key would flicker, and a held Escape would go on to close the window. */
const ONCE = new Set(["1", "t", "g", "i", "s", "f", "f5", "f11", "escape", "?", "f1"]);

export interface Controller {
  readonly stage: HTMLElement;
  wheelMode(): WheelMode;
  slide(): Slide | null;
  touch(): void;
  pointerDown(): void;
  go(step: number): void;
  jump(where: "first" | "last"): void;
  zoomBy(factor: number, cx?: number, cy?: number): void;
  zoomStep(dir: 1 | -1, repeat: boolean): void;
  command(command: Command): void;
  showMenu(x: number, y: number, target: EventTarget | null): void;
  zoomFit(): void;
  toggleActual(cx: number, cy: number): void;
  rotate(dir: 1 | -1): void;
  toggleStrip(): void;
  toggleGallery(): void;
  galleryOpen(): boolean;
  toggleInfo(): void;
  toggleSlideshow(): void;
  toggleSettings(): void;
  showShortcuts(): void;
  toggleFullscreen(): void;
  escape(): void;
  closeWindow(): void;
  minimize(): void;
  toggleMaximized(): void;
  dragWindow(): void;
}

/** Cursor position relative to the stage centre, the origin zoom math works in. */
function fromCentre(stage: HTMLElement, e: { clientX: number; clientY: number }): [number, number] {
  const r = stage.getBoundingClientRect();
  return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
}

/** On-screen buttons mirror the keyboard shortcuts. */
export function bindButtons(root: HTMLElement, ctl: Controller): void {
  const on = (sel: string, fn: () => void) => root.querySelector(sel)!.addEventListener("click", fn);
  // A mouse-clicked button must not keep the keyboard: Space would otherwise click it again as well as navigate.
  root.addEventListener("click", (e) => {
    if ((e as MouseEvent).detail > 0) (e.target as Element).closest("button")?.blur();
  });
  on("#prev", () => ctl.go(-1));
  on("#next", () => ctl.go(1));
  on("#btn-strip", () => ctl.toggleStrip());
  on("#btn-grid", () => ctl.toggleGallery());
  on("#btn-full", () => ctl.toggleFullscreen());
  on("#btn-info", () => ctl.toggleInfo());
  on("#btn-show", () => ctl.toggleSlideshow());
  on("#btn-gear", () => ctl.toggleSettings());
  on("#btn-rot-l", () => ctl.rotate(-1));
  on("#btn-rot-r", () => ctl.rotate(1));
  on("#btn-open", () => ctl.command("open"));
  on("#btn-close", () => ctl.closeWindow());
  on("#btn-min", () => ctl.minimize());
  on("#btn-max", () => ctl.toggleMaximized());
  // The top bar doubles as the title bar of the frameless window: drag to move, double-click to toggle.
  root.querySelector(".hud")!.addEventListener("mousedown", (e) => {
    const m = e as MouseEvent;
    if (m.button !== 0 || !root.classList.contains("frameless") || (m.target as Element).closest("button")) return;
    if (m.detail === 2) ctl.toggleMaximized();
    else ctl.dragWindow();
  });
}

export function bindInput(ctl: Controller): void {
  const { stage } = ctl;
  const wheel = new WheelAccumulator();

  for (const ev of ["mousemove", "pointerdown", "keydown"]) addEventListener(ev, () => ctl.touch());

  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 40 : 1; // lines -> px
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      const sideways = e.shiftKey || Math.abs(dx) > Math.abs(dy);
      // Ctrl+wheel is also what a trackpad pinch sends, so it always zooms.
      const zoom = e.ctrlKey || (ctl.wheelMode() === "zoom" && !sideways);
      if (zoom) {
        wheel.reset();
        ctl.zoomBy(Math.exp(-dy * WHEEL_ZOOM), ...fromCentre(stage, e));
        return;
      }
      const steps = wheel.push(sideways ? dx || dy : dy);
      for (let i = 0; i < Math.min(Math.abs(steps), 3); i++) ctl.go(Math.sign(steps));
    },
    { passive: false },
  );

  stage.addEventListener("dblclick", (e) => ctl.toggleActual(...fromCentre(stage, e)));

  // the slide is kept: a navigation mid-drag must not pan the next picture by this one's offsets
  let drag: { slide: Slide; x: number; y: number; vx: number; vy: number } | null = null;
  stage.addEventListener("pointerdown", (e) => {
    ctl.pointerDown();
    const s = ctl.slide();
    if (e.button !== 0 || !s?.pannable) return;
    drag = { slide: s, x: e.clientX, y: e.clientY, vx: s.view.x, vy: s.view.y };
    stage.setPointerCapture(e.pointerId);
    s.el.classList.add("panning");
  });
  stage.addEventListener("pointermove", (e) => {
    if (drag && ctl.slide() === drag.slide) drag.slide.panTo(drag.vx + e.clientX - drag.x, drag.vy + e.clientY - drag.y);
  });
  const end = () => {
    drag?.slide.el.classList.remove("panning");
    drag = null;
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);

  addEventListener("keydown", (e) => {
    if (e.altKey || e.metaKey || ownsKey(e.target as HTMLElement | null, e.key)) return;
    const k = e.key;
    if (e.repeat && ONCE.has(k.toLowerCase())) return e.preventDefault();
    // The gallery moves its own focus and keeps the arrows, letters and zoom keys for itself.
    // Ctrl + arrows, + or - are among them: they would change the picture hidden behind the grid.
    if (ctl.galleryOpen() && !(e.ctrlKey ? /^[cop]$/i : /^(g|\?|Escape|F1|F11)$/i).test(k)) return;
    if (e.ctrlKey) {
      const lower = k.toLowerCase();
      let handled = true;
      if (lower === "c") {
        if (getSelection()?.toString()) return; // text selected in the info panel: let the browser copy it
        if (!e.repeat) ctl.command("copy");
      } else if (lower === "o") {
        if (!e.repeat) ctl.command("open");
      } else if (lower === "p") {
        if (!e.repeat) ctl.command("print");
      } else if (k === "ArrowRight") ctl.go(10);
      else if (k === "ArrowLeft") ctl.go(-10);
      else handled = false; // other Ctrl combinations (Ctrl+R, Ctrl+0 ...) keep their plain-key meaning
      if (handled) {
        e.preventDefault();
        return;
      }
    }
    if (k === "ArrowRight" || k === "PageDown" || k === "k" || k === "K" || (k === " " && !e.shiftKey)) ctl.go(1);
    else if (k === "ArrowLeft" || k === "PageUp" || k === "j" || k === "J" || k === "Backspace" || (k === " " && e.shiftKey)) ctl.go(-1);
    else if (k === "Home") ctl.jump("first");
    else if (k === "End") ctl.jump("last");
    else if (k === "+" || k === "=" || k === "ArrowUp") ctl.zoomStep(1, e.repeat);
    else if (k === "-" || k === "_" || k === "ArrowDown") ctl.zoomStep(-1, e.repeat);
    else if (k === "0") ctl.zoomFit();
    else if (k === "1") ctl.toggleActual(0, 0);
    else if (k === "o" || k === "O") {
      if (!e.repeat) ctl.command("open");
    }
    else if (k === "r") ctl.rotate(1);
    else if (k === "R") ctl.rotate(-1);
    else if (k === "t" || k === "T") ctl.toggleStrip();
    else if (k === "g" || k === "G") ctl.toggleGallery();
    else if (k === "i" || k === "I") ctl.toggleInfo();
    else if (k === "s" || k === "S" || k === "F5") ctl.toggleSlideshow();
    else if (k === "f" || k === "F" || k === "F11") ctl.toggleFullscreen();
    else if (k === "?" || k === "F1") ctl.showShortcuts();
    else if (k === "Escape") ctl.escape();
    else return;
    e.preventDefault();
  });
  stage.ownerDocument.addEventListener("contextmenu", (e) => {
    if (e.target instanceof HTMLInputElement) return; // keep the native copy/paste menu in fields
    e.preventDefault();
    ctl.showMenu(e.clientX, e.clientY, e.target);
  });
}
