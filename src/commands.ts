import { copyImage, openWith, pickImage, revealInFolder, setLockScreen, setWallpaper, sharePicture, srcFor } from "./api";
import { CopyError, copyFromPage } from "./copy-page";
import { isPageCopy } from "./formats";
import { t } from "./i18n";
import { printPicture } from "./print";

export type Command = "copy" | "open" | "reveal" | "openWith" | "wallpaper" | "lockScreen" | "print" | "share";
export type Shrunk = { w: number; h: number } | null;

interface Host {
  path(): string | null;
  /** `ok` marks a confirmation, as opposed to a problem. */
  notify(text: string, ok?: boolean): void;
}

/**
 * Formats the backend cannot decode (AVIF, SVG) are copied from the page; everything else goes through the
 * backend, and its errors are reported as they are rather than retried by the page.
 */
export function copyPicture(
  path: string,
  backend: (path: string) => Promise<Shrunk>,
  page: (path: string) => Promise<Shrunk>,
  pageOnly: (path: string) => boolean,
): Promise<Shrunk> {
  return pageOnly(path) ? page(path) : backend(path);
}

/** File-level actions: clipboard, open dialog, Explorer, desktop pictures, print and share. */
export class Commands {
  private picking = false; // one open dialog at a time, whatever the input path

  constructor(
    private readonly host: Host,
    private readonly open: (path: string) => Promise<void>,
  ) {}

  /** Acts on `path`, by default the picture on screen. */
  async run(command: Command, path = this.host.path()): Promise<void> {
    try {
      if (command === "open") {
        if (this.picking) return;
        this.picking = true;
        const picked = await pickImage().finally(() => (this.picking = false));
        if (picked) await this.open(picked);
      } else if (!path) {
        return;
      } else if (command === "copy") {
        const shrunk = await copyPicture(path, copyImage, copyFromPage, isPageCopy);
        this.host.notify(shrunk ? t("msg.copiedDownscaled", { w: shrunk.w, h: shrunk.h }) : t("msg.copied"), true);
      } else if (command === "reveal") {
        await revealInFolder(path);
      } else if (command === "openWith") {
        await openWith(path);
      } else if (command === "wallpaper") {
        await setWallpaper(path);
        this.host.notify(t("msg.wallpaperSet"), true);
      } else if (command === "lockScreen") {
        await setLockScreen(path);
        this.host.notify(t("msg.lockScreenSet"), true);
      } else if (command === "print") {
        await printPicture(srcFor(path));
      } else {
        await sharePicture(path);
      }
    } catch (err) {
      this.host.notify(err instanceof CopyError ? t(err.key) : String(err));
    }
  }
}
