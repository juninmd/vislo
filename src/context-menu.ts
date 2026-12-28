import { FocusReturn } from "./focus-return";

export interface MenuItem {
  label: string;
  hint?: string;
  disabled?: boolean;
  run: () => void;
}

export type MenuEntry = MenuItem | "separator";

/** Origin that keeps a box of `size` inside `limit`; a box larger than the limit sits at 0 and scrolls. */
export function clampToViewport(pos: number, size: number, limit: number): number {
  return Math.max(0, Math.min(pos, limit - size));
}

/** Keyboard-reachable popup menu; closes on any outside click, scroll, resize or blur. */
export class ContextMenu {
  private readonly focusReturn = new FocusReturn();

  constructor(private readonly el: HTMLElement) {
    el.addEventListener("keydown", (e) => this.onKey(e));
    document.addEventListener("pointerdown", (e) => {
      if (!el.hidden && !el.contains(e.target as Node)) this.hide();
    });
    for (const ev of ["wheel", "resize", "blur"]) addEventListener(ev, () => this.hide(), { passive: true });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(x: number, y: number, entries: readonly MenuEntry[]): void {
    if (this.el.hidden) this.focusReturn.save();
    this.el.replaceChildren(...entries.map((entry) => this.row(entry)));
    this.el.hidden = false;
    // Measure from the corner: at a stale offset the box shrinks to the space left and wraps taller than it will be.
    this.el.style.left = "0px";
    this.el.style.top = "0px";
    const { offsetWidth: width, offsetHeight: height } = this.el; // not the transformed rect: the entry animation scales it
    this.el.style.left = `${clampToViewport(x, width, innerWidth)}px`;
    this.el.style.top = `${clampToViewport(y, height, innerHeight)}px`;
    this.buttons().find((b) => !b.disabled)?.focus();
  }

  hide(): void {
    if (this.el.hidden) return;
    const hadFocus = this.el.contains(document.activeElement);
    this.el.hidden = true; // the rows stay until the next show(), so the exit transition has something to fade
    this.focusReturn.restore(hadFocus);
  }

  private row(entry: MenuEntry): HTMLElement {
    if (entry === "separator") return document.createElement("hr");
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.disabled = !!entry.disabled;
    b.append(entry.label);
    if (entry.hint) {
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = entry.hint;
      b.append(hint);
    }
    b.addEventListener("click", () => {
      this.hide();
      entry.run();
    });
    return b;
  }

  private buttons(): HTMLButtonElement[] {
    return [...this.el.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  }

  private onKey(e: KeyboardEvent): void {
    const items = this.buttons();
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const move = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (e.key === "ArrowDown") move(at + 1);
    else if (e.key === "ArrowUp") move(at - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(-1);
    else if (e.key === "Escape" || e.key === "Tab") this.hide();
    else {
      e.stopPropagation(); // Enter/Space activate the focused button natively; no shortcut may steal them
      return;
    }
    e.preventDefault();
    e.stopPropagation(); // the global shortcuts must not see keys meant for the menu
  }
}
