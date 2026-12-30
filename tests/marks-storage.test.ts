import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { loadMarks, MARKS_KEY, saveMarks, syncHiddenCookie } from "@/marks/browser";
import { HIDDEN_COOKIE, type Mark, markKey, parseHidden } from "@/marks/marks";

const key = markKey("himalayas", "1");
const NOW = Date.UTC(2026, 11, 30, 12);
const hidden: Mark = {
  kind: "hidden",
  at: NOW,
  keys: [key],
  title: "Developer",
  company: "Acme",
  url: "https://example.com/1",
};

/** Just enough of a browser: one storage and one cookie jar. */
const jar = new Map<string, string>();
const saved = new Map<string, string>();
const blocked = { read: false, write: false };

function refuse(): never {
  throw new DOMException("blocked", "SecurityError");
}

function cookie(): string | undefined {
  return jar.get(HIDDEN_COOKIE);
}

beforeEach(() => {
  jar.clear();
  saved.clear();
  blocked.read = false;
  blocked.write = false;
  vi.stubGlobal("localStorage", {
    getItem: (name: string) => (blocked.read ? refuse() : (saved.get(name) ?? null)),
    setItem: (name: string, value: string) =>
      blocked.write ? refuse() : void saved.set(name, value),
  });
  vi.stubGlobal("document", {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(text: string) {
      const [pair = "", ...options] = text.split("; ");
      const [name = "", value = ""] = pair.split("=");
      if (options.includes("Max-Age=0")) jar.delete(name);
      else jar.set(name, value);
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("marks in the browser", () => {
  test("saves the marks and tells the server what to leave out", () => {
    expect(saveMarks([hidden], NOW)).toBe(true);
    expect(loadMarks()).toEqual([hidden]);
    expect(parseHidden(cookie(), NOW)(key)).toBe(true);
  });

  test("removing the last mark clears the cookie", () => {
    saveMarks([hidden], NOW);
    expect(saveMarks([], NOW)).toBe(true);
    expect(cookie() ?? "").toBe("");
  });

  test("blocked storage: nothing is saved, the caller is told, the cookie stays as it was", () => {
    blocked.write = true;
    expect(saveMarks([hidden], NOW)).toBe(false);
    expect(cookie()).toBeUndefined();
  });

  test("unreadable storage is not the same as an empty list", () => {
    expect(loadMarks()).toEqual([]);
    blocked.read = true;
    expect(loadMarks()).toBeNull();
  });

  test("broken saved text reads as an empty list", () => {
    saved.set(MARKS_KEY, "{oops");
    expect(loadMarks()).toEqual([]);
  });
});

describe("the cookie follows the saved marks", () => {
  test("a lost cookie is written again, a correct one is left alone", () => {
    saveMarks([hidden], NOW);
    expect(syncHiddenCookie(NOW)).toBe(false);
    jar.clear();
    expect(syncHiddenCookie(NOW)).toBe(true);
    expect(parseHidden(cookie(), NOW)(key)).toBe(true);
  });

  test("nothing saved and no cookie: nothing changes", () => {
    expect(syncHiddenCookie(NOW)).toBe(false);
  });

  test("unreadable storage does not clear the cookie", () => {
    saveMarks([hidden], NOW);
    const before = cookie();
    blocked.read = true;
    expect(syncHiddenCookie(NOW)).toBe(false);
    expect(cookie()).toBe(before);
  });
});
