const SLIDER_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** The parts of a focused element this needs, so the rule runs without a DOM in tests. */
interface Focused {
  tagName?: string;
  type?: string;
}

/**
 * Whether the focused control needs `key` for itself, so no shortcut may take it. A checkbox or a button keeps the
 * focus after use but only answers to its activation keys: the arrows and letters must go on working.
 */
export function ownsKey(target: Focused | null, key: string): boolean {
  if (key === "Escape") return false; // always leaves whatever is open
  switch (target?.tagName) {
    case "BUTTON":
      return key === " " || key === "Enter";
    case "INPUT":
      if (target.type === "checkbox") return key === " ";
      if (target.type === "range") return SLIDER_KEYS.has(key);
      return true;
    case "SELECT":
      return true;
    default:
      return false;
  }
}
