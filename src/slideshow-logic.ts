/** Next index in a looping slideshow; a single image has nowhere to go. */
export function nextSlide(index: number, len: number): number | null {
  if (len < 2) return null;
  return (index + 1) % len;
}

/**
 * The pictures of a slideshow in random order, none twice until all were shown. The next one is decided before it is
 * needed, so it can be decoded ahead: asking again gives the same answer until that picture is up.
 */
export class Shuffle {
  private left: number[] = []; // not shown yet in this round, `picked` aside
  private picked: number | null = null;
  private len = 0;

  constructor(private readonly random: () => number = Math.random) {}

  after(index: number, len: number): number | null {
    if (len < 2) return null;
    if (len !== this.len) {
      this.len = len; // the folder changed under the show: positions mean other pictures now
      this.left = [];
      this.picked = null;
    }
    this.left = this.left.filter((i) => i !== index);
    if (this.picked === null || this.picked === index) {
      if (this.left.length === 0) this.left = Array.from({ length: len }, (_, i) => i).filter((i) => i !== index);
      this.picked = this.left.splice(Math.floor(this.random() * this.left.length), 1)[0];
    }
    return this.picked;
  }
}

/** A slideshow of fewer than two pictures would go fullscreen only to stop on its first tick. */
export const canSlideshow = (len: number): boolean => nextSlide(0, len) !== null;
