import { type Key, t } from "./i18n";

/** The keys worth knowing, most used first. Aliases (J/K, Page Up/Down...) work too but would only make it longer. */
export const SHORTCUTS: readonly { keys: readonly string[]; label: Key }[] = [
  { keys: ["←", "→"], label: "panel.wheelNavigate" },
  { keys: ["Ctrl+←", "Ctrl+→"], label: "keys.skip" },
  { keys: ["Home", "End"], label: "keys.ends" },
  { keys: ["+", "-"], label: "keys.zoom" },
  { keys: ["0"], label: "keys.fit" },
  { keys: ["1"], label: "keys.actual" },
  { keys: ["R"], label: "hud.rotateRight" },
  { keys: ["Shift+R"], label: "hud.rotateLeft" },
  { keys: ["G"], label: "hud.gallery" },
  { keys: ["T"], label: "hud.filmstrip" },
  { keys: ["I"], label: "hud.info" },
  { keys: ["S"], label: "hud.slideshow" },
  { keys: ["F"], label: "hud.fullscreen" },
  { keys: ["O"], label: "action.open" },
  { keys: ["Ctrl+C"], label: "menu.copy" },
  { keys: ["Ctrl+P"], label: "menu.print" },
  { keys: ["?"], label: "keys.title" },
  { keys: ["Esc"], label: "hud.close" },
];

/** The list of shortcuts over the picture. The browser's modal dialog traps the focus and hands it back. */
export class ShortcutHelp {
  constructor(private readonly el: HTMLDialogElement) {
    el.querySelector("button")!.addEventListener("click", () => el.close());
    el.addEventListener("click", (e) => {
      if (e.target === el) el.close(); // the backdrop: everything inside is a child
    });
    // No shortcut may act on the picture behind it. Escape is closed here: the page's own would go on to close the window.
    el.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key !== "Escape" && e.key !== "?" && e.key !== "F1") return;
      e.preventDefault();
      if (!e.repeat) el.close();
    });
  }

  show(): void {
    if (this.el.open) return;
    this.el.querySelector("dl")!.replaceChildren(...SHORTCUTS.map(row)); // now, in the language of now
    this.el.showModal();
  }
}

function row({ keys, label }: (typeof SHORTCUTS)[number]): HTMLElement {
  const name = document.createElement("dt");
  name.textContent = t(label);
  const value = document.createElement("dd");
  for (const key of keys) {
    const kbd = document.createElement("kbd");
    kbd.textContent = key;
    value.append(kbd);
  }
  const line = document.createElement("div");
  line.append(name, value);
  return line;
}
