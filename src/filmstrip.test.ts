import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => {
  type Load = { img: HTMLImageElement; path: string; size: number; settled?: () => void };
  const loads: Load[] = [];
  return { loads };
});

vi.mock("./thumb", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./thumb")>();
  return {
    ...actual,
    loadThumb: (img: HTMLImageElement, path: string, size: number, settled?: () => void) => {
      mock.loads.push({ img, path, size, settled });
    },
  };
});

import { Filmstrip } from "./filmstrip";

class FakeClassList {
  private names = new Set<string>();
  add(...names: string[]) {
    for (const name of names) this.names.add(name);
  }
  remove(...names: string[]) {
    for (const name of names) this.names.delete(name);
  }
  toggle(name: string, force?: boolean) {
    const on = force ?? !this.names.has(name);
    if (on) this.names.add(name);
    else this.names.delete(name);
    return on;
  }
  contains(name: string) {
    return this.names.has(name);
  }
}

class FakeElement {
  readonly classList = new FakeClassList();
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  className = "";
  tabIndex = 0;
  clientWidth = 0;
  constructor(readonly tagName: string) {}
  addEventListener(_type: string, _listener: unknown, _options?: unknown) {}
  append(child: unknown) {
    const node = child as FakeElement;
    node.parent = this;
    this.children.push(node);
  }
  remove() {
    const parent = this.parent;
    if (!parent) return;
    const at = parent.children.indexOf(this);
    if (at >= 0) parent.children.splice(at, 1);
    this.parent = null;
  }
}

class FakeImage {
  decoding = "";
  draggable = true;
  alt = "";
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const events = { select: () => {}, step: () => {}, hover: () => {} };

function makeRoot(width = 1000): FakeElement {
  const root = new FakeElement("div");
  root.clientWidth = width;
  return root;
}

function makeStrip(root: FakeElement): Filmstrip {
  return new Filmstrip(root as unknown as HTMLElement, events);
}

beforeEach(() => {
  mock.loads.length = 0;
  vi.stubGlobal("document", { createElement: (tag: string) => new FakeElement(tag) });
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => vi.unstubAllGlobals());

const files = Array.from({ length: 160 }, (_, i) => `C:/pics/${i}.jpg`);

describe("Filmstrip thumbnail queue", () => {
  it("starts at most six thumbnail loads at once and starts the next when a slot releases", () => {
    const root = makeRoot();
    const strip = makeStrip(root);
    strip.build(files, 0);

    expect(root.children.length).toBeGreaterThan(6);
    expect(mock.loads).toHaveLength(6);
    expect(mock.loads.map((l) => l.path)).toEqual(files.slice(0, 6));

    mock.loads[0]!.settled?.();
    expect(mock.loads).toHaveLength(7);
    expect(mock.loads[6]!.path).toBe(files[6]);
  });

  it("drops queued loads for cells that leave the screen after a jump", () => {
    const root = makeRoot();
    const strip = makeStrip(root);
    strip.build(files, 0);
    const oldIndices = root.children.map((cell) => Number(cell.dataset.i));
    expect(oldIndices.length).toBeGreaterThan(6);
    const pendingOld = new Set(oldIndices.slice(6).map((i) => files[i]!));
    const oldInFlight = [...mock.loads];

    strip.setActive(60, false);
    expect(mock.loads).toHaveLength(6);
    const newIndices = new Set(root.children.map((cell) => Number(cell.dataset.i)));
    for (const load of oldInFlight) load.settled?.();

    const newlyStarted = mock.loads.slice(6);
    expect(newlyStarted).toHaveLength(6);
    expect(newlyStarted.some((l) => pendingOld.has(l.path))).toBe(false);
    expect(newlyStarted.every((l) => newIndices.has(files.indexOf(l.path)))).toBe(true);
  });

  it("still loads a removed and recreated index after its old in-flight request releases", () => {
    const root = makeRoot();
    const strip = makeStrip(root);
    strip.build(files, 0);
    const oldLoad = mock.loads.find((l) => l.path === files[0]);
    expect(oldLoad).toBeDefined();

    strip.setActive(60, false);
    expect(mock.loads).toHaveLength(6);
    strip.setActive(0, false);
    expect(mock.loads).toHaveLength(6); // the new cell waits while the old request still holds a slot

    oldLoad!.settled?.();
    expect(mock.loads).toHaveLength(7);
    const recreated = mock.loads[6]!;
    expect(recreated.path).toBe(files[0]);
    expect(recreated.img).not.toBe(oldLoad!.img);
  });
});
