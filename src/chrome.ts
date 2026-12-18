import { getCurrentWindow } from "@tauri-apps/api/window";
import * as api from "./api";
import { windowShown } from "./handoff";
import type { Box } from "./zoom";

const win = getCurrentWindow();

/** Sizes the (still hidden) window around the first image and shows it, in a single IPC call. */
export const showFitted = (natural: Box | null, fullscreen = false): Promise<void> =>
  api.showFitted(natural?.w ?? null, natural?.h ?? null, fullscreen).finally(() => windowShown(undefined, undefined, undefined, () => void api.splashRelease()));

export async function isFullscreen(): Promise<boolean> {
  return win.isFullscreen();
}

// Fullscreen and maximize go through the backend: it drops the maximized state around fullscreen
// (a maximized window would not cover the taskbar) and restores it afterwards.
// Requests run one after another: two quick presses would otherwise both read "windowed" and both enter.
let pending: Promise<unknown> = Promise.resolve();

function queued<T>(task: () => Promise<T>): Promise<T> {
  const run = pending.then(task);
  pending = run.catch(() => undefined); // a failure is the caller's to report; the queue goes on
  return run;
}

export function toggleFullscreen(): Promise<void> {
  return queued(async () => api.setFullscreen(!(await win.isFullscreen())));
}

export const isMaximized = (): Promise<boolean> => win.isMaximized();

/** Reads and then changes the state in one queued step, so no other request runs in between. */
export const withFullscreen = <T>(task: (on: boolean) => Promise<T>): Promise<T> =>
  queued(async () => task(await win.isFullscreen()));

export const toggleMaximized = (natural: Box | null): Promise<boolean> => api.toggleMaximized(natural?.w ?? null, natural?.h ?? null);

/** Leaves fullscreen if it is still on, else closes; serialized with every other fullscreen request. */
export const exitFullscreenOrClose = (): Promise<void> =>
  withFullscreen(async (on) => {
    if (on) await api.setFullscreen(false);
    else await win.close();
  });

/** Drags the window by the top bar; a maximized window stays put. */
export async function dragWindow(): Promise<void> {
  if (!(await win.isMaximized()) && !(await win.isFullscreen())) await win.startDragging();
}

export const setTitle = (title: string) => win.setTitle(title);
export const closeWindow = () => win.close();
export const minimizeWindow = () => win.minimize();
