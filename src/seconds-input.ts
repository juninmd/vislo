/** Seconds text field to ms, clamped to the backend range; blank or non-numeric keeps the fallback. */
export function secondsToMs(text: string, fallbackMs: number, minS: number, maxS: number): number {
  const trimmed = text.trim();
  const n = Number(trimmed);
  if (trimmed === "" || !Number.isFinite(n) || n < 0) return fallbackMs; // a cleared field is not "0 s"
  return Math.round(Math.min(Math.max(n, minS), maxS) * 1000); // out-of-range text would fail the u32 contract
}
