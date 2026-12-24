type Query = (selector: string) => Element | null;

/** The on/off buttons of the bar, and what on the page says they are on. The look is CSS; this is for screen readers. */
const TOGGLES: readonly (readonly [button: string, on: string])[] = [
  ["#btn-strip", "#app.strip-on"],
  ["#btn-show", "#app.slideshow"],
  ["#btn-info", "#info.show"],
  ["#btn-gear", "#panel.show"],
  ["#btn-grid", "#gallery:not([hidden])"],
];

export function syncPressed(q: Query): void {
  for (const [button, on] of TOGGLES) q(button)?.setAttribute("aria-pressed", String(q(on) !== null));
}

/** Panels open and close from many places (buttons, keys, the menu, Escape): watch the result instead of each cause. */
export function watchPressed(app: HTMLElement): void {
  const q: Query = (selector) => document.querySelector(selector);
  const observer = new MutationObserver(() => syncPressed(q));
  observer.observe(app, { attributeFilter: ["class"] });
  for (const id of ["info", "panel", "gallery"]) observer.observe(q(`#${id}`)!, { attributeFilter: ["class", "hidden"] });
  syncPressed(q);
}

/** What is announced when another picture comes up. */
export const spokenPosition = (name: string, index: number, total: number): string =>
  total > 1 ? `${name}, ${index + 1} / ${total}` : name;
