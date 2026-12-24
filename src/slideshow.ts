export interface SlideshowHost {
  displayMs(): number;
  fadeMs(): number;
  /** Starts the transition to the next picture and settles once it is up; null when there is nowhere to go. */
  advance(fadeMs: number): Promise<void> | null;
  changed(running: boolean): void;
}

/** A picture that never arrives (a share that hangs) must not end the show: it moves on after this long. */
export const MAX_WAIT_MS = 30_000;

/** Timer loop only: transitions, fullscreen and captions are the host's business. */
export class Slideshow {
  private timer = 0;
  /** Which wait is current: the end of an older one, overtaken by a stop or a manual jump, counts for nothing. */
  private turn = 0;
  running = false;

  constructor(private readonly host: SlideshowHost) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.host.changed(true);
    this.schedule(this.host.displayMs());
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    clearTimeout(this.timer);
    this.host.changed(false);
  }

  toggle(): void {
    if (this.running) this.stop();
    else this.start();
  }

  /** After a manual jump the picture gets its full display time again, counted from when it is up. */
  restart(shown: Promise<void>): void {
    if (this.running) this.display(shown, this.host.displayMs());
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer);
    this.turn++;
    this.timer = window.setTimeout(() => this.next(), ms);
  }

  private next(): void {
    if (!this.running) return;
    const fade = this.host.fadeMs();
    const shown = this.host.advance(fade);
    if (shown) this.display(shown, this.host.displayMs() + fade);
    else this.stop();
  }

  /**
   * Counts the display time only once the picture is up. Counting while it still loads would ask for the next
   * one first, and pictures slower than the display time would be skipped without ever being seen.
   */
  private display(shown: Promise<void>, ms: number): void {
    this.schedule(MAX_WAIT_MS);
    const turn = this.turn;
    const up = (): void => {
      if (this.running && turn === this.turn) this.schedule(ms);
    };
    shown.then(up, up);
  }
}
