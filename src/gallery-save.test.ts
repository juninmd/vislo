import { describe, expect, it } from "vitest";
import type { Settings } from "./api";
import { mergeGallerySettings } from "./gallery-save";

const base = { gallery_size: 120, gallery_square: false, background: "dark" } as Settings;

describe("mergeGallerySettings", () => {
  it("keeps newer panel fields when a late gallery response arrives", () => {
    // the panel switched background to black while the gallery save was in flight
    const newer = { ...base, background: "black" } as Settings;
    const savedGallery = { ...base, gallery_size: 200, gallery_square: true } as Settings;
    const merged = mergeGallerySettings(newer, savedGallery);
    expect(merged.background).toBe("black");
    expect(merged.gallery_size).toBe(200);
    expect(merged.gallery_square).toBe(true);
  });
});
