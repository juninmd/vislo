import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  fullscreen: false,
  maximized: false,
  closed: 0,
  calls: [] as string[],
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isFullscreen: vi.fn(async () => state.fullscreen),
    isMaximized: vi.fn(async () => state.maximized),
    close: vi.fn(async () => {
      state.closed++;
    }),
  }),
}));

vi.mock("./api", () => ({
  showFitted: vi.fn(),
  splashRelease: vi.fn(),
  toggleMaximized: vi.fn(),
  setFullscreen: vi.fn(async (on: boolean) => {
    state.calls.push(`set:${on}`);
    state.fullscreen = on;
  }),
}));

import { exitFullscreenOrClose, toggleFullscreen } from "./chrome";

beforeEach(() => {
  state.fullscreen = false;
  state.maximized = false;
  state.closed = 0;
  state.calls = [];
});

describe("fullscreen queue", () => {
  it("exits fullscreen once and then closes on two rapid Escape presses", async () => {
    state.fullscreen = true;
    await Promise.all([exitFullscreenOrClose(), exitFullscreenOrClose()]);
    expect(state.fullscreen).toBe(false);
    expect(state.calls).toEqual(["set:false"]);
    expect(state.closed).toBe(1);
  });

  it("waits for a queued fullscreen toggle before deciding whether to exit or close", async () => {
    await Promise.all([toggleFullscreen(), exitFullscreenOrClose()]);
    expect(state.fullscreen).toBe(false);
    expect(state.closed).toBe(0);
  });
});
