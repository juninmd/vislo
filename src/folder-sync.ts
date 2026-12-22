import { type Album, listChanged } from "./api";

interface Synced {
  files(): readonly string[];
  stamps(): readonly string[];
  position(): number;
  refresh(album: Album): void;
  /** The file on screen was deleted and the folder has no other picture. */
  gone(): void;
}

export const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((f, i) => f === b[i]);

/** When the shown file is gone, the closest remaining neighbour (next first), or null. */
export function neighbour(files: readonly string[], index: number): string | null {
  return files[index + 1] ?? files[index - 1] ?? null;
}

/**
 * Only a file that is really gone moves the view. Any other failure (a share that is briefly
 * unreachable, a locked file) keeps the picture; the next focus simply tries again.
 */
export function neighbourIfGone(err: unknown, files: readonly string[], index: number): string | null {
  return isGone(err) ? neighbour(files, index) : null;
}

const isGone = (err: unknown): boolean =>
  typeof err === "object" && err !== null && (err as { kind?: unknown }).kind === "not_found";

/** Asks the backend for the folder of `path`: `null` when the folder still has `stamp`. */
export type ListChanged = (path: string, stamp: string | null) => Promise<Album | null>;

/**
 * One focus check. The stamp it keeps is the folder's last-seen modification stamp, so an
 * unchanged folder costs one cheap call and no re-listing.
 */
export function createFocusCheck(
  viewer: Synced,
  open: (path: string) => Promise<void>,
  check: ListChanged,
): () => Promise<void> {
  let busy = false;
  // null means unknown: the first check lists the folder in full and learns the stamp.
  let stamp: string | null = null;
  return async () => {
    const files = viewer.files();
    const stamps = viewer.stamps();
    const index = viewer.position();
    const shown = files[index];
    if (!shown || busy) return;
    busy = true;
    try {
      const album = await check(shown, stamp);
      // the user may have opened another folder meanwhile: its listing must not replace this one
      if (album && viewer.files().includes(shown)) {
        stamp = album.stamp;
        // a rewritten file keeps its name: the per-file stamps catch it, so its cached pixels are dropped
        const rewritten = album.file_stamps !== undefined && !sameList(album.file_stamps, stamps);
        if (rewritten || !sameList(album.files, files)) viewer.refresh(album);
      }
    } catch (err) {
      // the user may have moved on during the await: a gone file they no longer view must not move them
      if (viewer.position() !== index || viewer.files()[index] !== shown) return;
      const next = neighbourIfGone(err, files, index);
      if (next) await open(next);
      else if (isGone(err)) viewer.gone();
    } finally {
      busy = false;
    }
  };
}

/**
 * Positions in a fresh listing of the picture on screen (`index`) and of one still being decoded
 * (`target`), found again by path: the listing was asked for before any navigation made meanwhile.
 * `wanted` is -1 when nothing else is pending or the pending picture is gone.
 */
export function relocate(old: readonly string[], album: Album, index: number, target: number): { index: number; wanted: number } {
  const find = (i: number): number => {
    const path = old[i];
    return path === undefined ? -1 : album.files.indexOf(path);
  };
  const shown = find(index);
  const at = shown >= 0 ? shown : album.index;
  const wanted = target === index ? -1 : find(target);
  return { index: at, wanted: wanted === at ? -1 : wanted };
}

/**
 * Re-lists the folder whenever the window regains focus, so files added or deleted in Explorer
 * show up without reopening. If the picture on screen was deleted, its neighbour is opened.
 */
export function bindFolderSync(viewer: Synced, open: (path: string) => Promise<void>): void {
  window.addEventListener("focus", createFocusCheck(viewer, open, listChanged));
}
