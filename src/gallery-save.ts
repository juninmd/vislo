import type { Settings } from "./api";

/**
 * Takes only the gallery fields from a save response: the response may be older than settings
 * applied from the panel while it was in flight, and must not overwrite them.
 */
export const mergeGallerySettings = (current: Settings, saved: Settings): Settings => ({
  ...current,
  gallery_size: saved.gallery_size,
  gallery_square: saved.gallery_square,
});
