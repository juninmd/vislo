import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isNative } from "./formats";

export interface Album {
  dir: string;
  files: string[];
  index: number;
  size: [number, number] | null;
  /** Folder modification stamp (ns, as text) read before listing; null when unavailable. */
  stamp: string | null;
  /** `mtime_ns-len` per entry of `files`; absent from backends older than the stamp. */
  file_stamps?: string[];
}

/** Rejected by `open_path`: only `not_found` means the picture was deleted. */
export interface OpenError {
  kind: "not_found" | "not_image" | "io";
  message: string;
}

/** Text to show for a failed command: a structured `OpenError` carries it in `message`. */
export const errorMessage = (err: unknown): string =>
  typeof err === "object" && err !== null && "kind" in err && "message" in err
    ? String(err.message)
    : String(err);

export interface Info {
  name: string;
  folder: string;
  size: number;
  modified_ms: number | null;
  created_ms: number | null;
  width: number | null;
  height: number | null;
  /** Container format (JPEG, PNG, CR2 ...). */
  format: string;
  /** Channels and bit depth when the header says (`RGB · 8 bit`). */
  color: string | null;
  rows: InfoRow[];
}

export interface InfoRow {
  group: string;
  /** Stable id; the UI translates the label from it. */
  key: string;
  value: string;
  /** The enumeration value behind `value`, when the field is one. */
  code: number | null;
}

export type WheelMode = "zoom" | "navigate";
export type Background = "dark" | "black" | "transparent";

export interface Settings {
  wheel: WheelMode;
  fullscreen_on_start: boolean;
  open_maximized: boolean;
  autohide_controls: boolean;
  background: Background;
  sharp_downscale: boolean;
  embedded_preview: boolean;
  filmstrip_3d: boolean;
  hover_preview: boolean;
  /** Edge of a gallery thumbnail in CSS pixels. */
  gallery_size: number;
  /** Gallery thumbnails are cropped to squares. */
  gallery_square: boolean;
  slideshow_display_ms: number;
  slideshow_fade_ms: number;
  slideshow_shuffle: boolean;
  keep_ready: boolean;
  start_with_windows: boolean;
  check_updates: boolean;
  /** `auto` follows the system; otherwise a code from i18n/core.ts LOCALES. */
  language: string;
}

export interface Update {
  version: string;
  notes: string;
  page: string;
  /** False for portable copies, which are sent to the release page instead. */
  installable: boolean;
}

export const openPath = (path: string) => invoke<Album>("open_path", { path });
/** `null` while the folder still has `stamp` (nothing to re-list); otherwise the fresh album. */
export const listChanged = (path: string, stamp: string | null) =>
  invoke<Album | null>("list_changed", { path, stamp });
export const fileInfo = (path: string) => invoke<Info>("file_info", { path });
export const getSettings = () => invoke<Settings>("get_settings");
export const setSettings = (settings: Settings) => invoke<Settings>("set_settings", { settings });
export const initialPath = () => invoke<string | null>("initial_path");
/** Format groups offered for default-app registration; an empty selection means all of them. */
export const registerAssociations = (groups: string[] = []) => invoke<void>("register_associations", { groups });
export const showFitted = (width: number | null, height: number | null, fullscreen: boolean) =>
  invoke<void>("show_fitted", { width, height, fullscreen });
export const splashRelease = () => invoke<void>("splash_release");
export const setFullscreen = (on: boolean) => invoke<void>("set_fullscreen", { on });
/** Maximized <-> windowed (windowed sizes the window to the picture); resolves to the new maximized state. */
export const toggleMaximized = (width: number | null, height: number | null) =>
  invoke<boolean>("toggle_maximized", { width, height });
/** Resolves to the size the picture was shrunk to for the clipboard, or null when it went over whole. */
export const copyImage = async (path: string): Promise<{ w: number; h: number } | null> => {
  const shrunk = await invoke<[number, number] | null>("copy_image", { path });
  return shrunk && { w: shrunk[0], h: shrunk[1] };
};
export const pickImage = () => invoke<string | null>("pick_image");
export const revealInFolder = (path: string) => invoke<void>("reveal_in_folder", { path });
export const openWith = (path: string) => invoke<void>("open_with", { path });
export const setWallpaper = (path: string) => invoke<void>("set_wallpaper", { path });
export const setLockScreen = (path: string) => invoke<void>("set_lock_screen", { path });
export const sharePicture = (path: string) => invoke<void>("share_picture", { path });
export const checkUpdate = () => invoke<Update | null>("check_update");
/** Downloads, verifies and runs the installer; the app quits and comes back updated. */
export const installUpdate = () => invoke<void>("install_update");
/** Stops the download `installUpdate` is running; the partial file is discarded. */
export const cancelUpdate = () => invoke<void>("cancel_update");
/** Bytes of the installer download so far; `total` is null when the server did not say. */
export interface UpdateProgress {
  received: number;
  total: number | null;
}
export const onUpdateProgress = (fn: (p: UpdateProgress) => void) =>
  listen<UpdateProgress>("update-progress", (e) => fn(e.payload));
export const openReleases = () => invoke<void>("open_releases");

export const query = (params: Record<string, string | number>): string =>
  Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");

export const route = (name: string, params: Record<string, string | number>) =>
  `${convertFileSrc(name, "vislo")}?${query(params)}`;

/**
 * What the webview should load for the full picture: the file itself, or converted in Rust.
 * The stamp only changes the URL, so the WebView cache never serves a superseded version.
 */
export const srcFor = (path: string, stamp?: string): string =>
  route(isNative(path) ? "o" : "c", stamp ? { p: path, v: stamp } : { p: path });
export const thumbSrc = (path: string, size: number) => route("t", { p: path, s: size });
export const previewSrc = (path: string) => route("v", { p: path });
export const fitSrc = (path: string, w: number, h: number) => route("f", { p: path, w, h });
