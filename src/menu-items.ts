import type { Command } from "./commands";
import type { MenuEntry } from "./context-menu";
import { t } from "./i18n";

export interface MenuActions {
  command(command: Command, path?: string): void;
  toggleInfo(path?: string): void;
  toggleSlideshow(): void;
  toggleStrip(): void;
  toggleGallery(): void;
  toggleFullscreen(): void;
  toggleSettings(): void;
  showShortcuts(): void;
}

/**
 * The right-click menu; file actions are greyed out until a picture is open. `path` is the gallery thumbnail that was
 * clicked; without it the actions are about the picture on screen.
 */
export function menuItems(a: MenuActions, hasPicture: boolean, path?: string): MenuEntry[] {
  const file = (label: string, command: Command, hint?: string): MenuEntry => ({ label, hint, disabled: !hasPicture, run: () => a.command(command, path) });
  return [
    file(t("menu.copy"), "copy", "Ctrl+C"),
    { label: t("action.open"), hint: "O", run: () => a.command("open") },
    file(t("menu.reveal"), "reveal"),
    file(t("menu.openWith"), "openWith"),
    "separator",
    file(t("menu.wallpaper"), "wallpaper"),
    file(t("menu.lockScreen"), "lockScreen"),
    file(t("menu.print"), "print", "Ctrl+P"),
    file(t("menu.share"), "share"),
    "separator",
    { label: t("hud.info"), hint: "I", disabled: !hasPicture, run: () => a.toggleInfo(path) },
    { label: t("hud.slideshow"), hint: "S", disabled: !hasPicture, run: () => a.toggleSlideshow() },
    { label: t("hud.filmstrip"), hint: "T", disabled: !hasPicture, run: () => a.toggleStrip() },
    { label: t("hud.gallery"), hint: "G", disabled: !hasPicture, run: () => a.toggleGallery() },
    { label: t("hud.fullscreen"), hint: "F", run: () => a.toggleFullscreen() },
    { label: t("hud.settings"), run: () => a.toggleSettings() },
    { label: t("keys.title"), hint: "?", run: () => a.showShortcuts() },
  ];
}
