import { describe, expect, it } from "vitest";
import { canSlideshow, nextSlide, Shuffle } from "./slideshow-logic";

describe("nextSlide", () => {
  it("advances and wraps to the first image", () => {
    expect(nextSlide(0, 3)).toBe(1);
    expect(nextSlide(2, 3)).toBe(0);
  });
  it("does nothing for a single image or empty album", () => {
    expect(nextSlide(0, 1)).toBeNull();
    expect(nextSlide(0, 0)).toBeNull();
  });
});

describe("canSlideshow", () => {
  it("needs at least two pictures", () => {
    expect(canSlideshow(2)).toBe(true);
    expect(canSlideshow(1)).toBe(false);
    expect(canSlideshow(0)).toBe(false);
  });
});

describe("Shuffle", () => {
  /** Follows the show for `steps` pictures, starting on `from`. */
  const play = (shuffle: Shuffle, from: number, len: number, steps: number) => {
    const seen = [from];
    for (let i = 0; i < steps; i++) seen.push(shuffle.after(seen[seen.length - 1], len)!);
    return seen;
  };

  it("shows every picture once before any comes back, round after round", () => {
    for (let run = 0; run < 50; run++) {
      const seen = play(new Shuffle(), 3, 7, 13);
      expect(new Set(seen.slice(0, 7)).size).toBe(7);
      expect(new Set(seen.slice(7, 13)).size).toBe(6);
      for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    }
  });

  it("does not simply follow the folder", () => {
    expect(play(new Shuffle(() => 0.999), 0, 5, 4)).toEqual([0, 4, 3, 2, 1]);
  });

  it("keeps its choice until that picture is up, so it can be decoded ahead", () => {
    const shuffle = new Shuffle();
    const next = shuffle.after(2, 9);
    expect(shuffle.after(2, 9)).toBe(next);
    expect(shuffle.after(5, 9)).toBe(next === 5 ? shuffle.after(5, 9) : next); // the user stepped elsewhere meanwhile
  });

  it("starts over when the folder changes size", () => {
    const shuffle = new Shuffle(() => 0.999);
    expect(shuffle.after(0, 10)).toBe(9);
    expect(shuffle.after(0, 4)).toBe(3);
  });

  it("has nowhere to go with a single picture", () => {
    expect(new Shuffle().after(0, 1)).toBeNull();
  });
});
