import { describe, expect, it } from "vitest";
import { t } from "./i18n";
import { type MenuActions, menuItems } from "./menu-items";
import { SHORTCUTS } from "./shortcut-help";

describe("SHORTCUTS", () => {
  it("lists each key and each action once", () => {
    const keys = SHORTCUTS.flatMap((s) => s.keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(SHORTCUTS.map((s) => s.label)).size).toBe(SHORTCUTS.length);
  });

  it("agrees with the hints of the right-click menu", () => {
    const actions = new Proxy({} as MenuActions, { get: () => () => undefined });
    const hinted = menuItems(actions, true).flatMap((e) => (e !== "separator" && e.hint ? [e] : []));
    expect(hinted.length).toBeGreaterThan(5);
    for (const { label, hint } of hinted) expect(SHORTCUTS.find((s) => t(s.label) === label)?.keys, label).toContain(hint);
  });
});
