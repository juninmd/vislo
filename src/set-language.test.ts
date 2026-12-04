import { describe, expect, it, vi } from "vitest";

// Each chunk waits on a gate so the test decides which language finishes loading first.
const gates = vi.hoisted(() => {
  const gate = () => {
    let open!: () => void;
    const promise = new Promise<void>((resolve) => (open = resolve));
    return { promise, open };
  };
  return { de: gate(), ru: gate() };
});

vi.mock("./i18n/de", async () => {
  await gates.de.promise;
  const { en } = await import("./i18n/en");
  return { default: { ...en, "empty.title": "DE title" } };
});

const root = { querySelectorAll: () => [] } as unknown as ParentNode;

describe("setLanguage", () => {
  it("ends on the last requested language even when an earlier chunk resolves last", async () => {
    const { setLanguage, currentLanguage, t } = await import("./i18n");
    const { default: ru } = await import("./i18n/ru");

    const de = setLanguage("de", root); // requested first, its chunk resolves last
    const ru2 = setLanguage("ru", root);
    gates.ru.open();
    expect(await ru2).toBe("ru");
    gates.de.open();
    expect(await de).toBe("ru");

    expect(currentLanguage()).toBe("ru");
    expect(t("empty.title")).toBe(ru["empty.title"]);
  });
});
