import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadMarks, MARKS_KEY } from "@/marks/browser";
import type { Mark } from "@/marks/marks";
import { removeMark, setMark, undoMark } from "@/marks/use-marks";

const NOW = Date.UTC(2026, 11, 30, 12);
const saved = new Map<string, string>();

function mark(kind: Mark["kind"], at: number, ...keys: string[]): Mark {
  return { kind, at, keys, title: "Developer", company: "Acme", url: "https://example.com/1" };
}

const put = (...marks: Mark[]) => saved.set(MARKS_KEY, JSON.stringify(marks));

beforeEach(() => {
  saved.clear();
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal("localStorage", {
    getItem: (name: string) => saved.get(name) ?? null,
    setItem: (name: string, value: string) => void saved.set(name, value),
  });
  vi.stubGlobal("document", { cookie: "" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("undo brings back every mark a joined card replaced, with its own rows and time", () => {
  const before = [
    mark("applied", NOW - 1, "a"),
    mark("later", NOW - 2, "x"),
    mark("later", NOW - 3, "b"),
  ];
  put(...before);
  const result = setMark(mark("applied", 0, "a", "b"), "hidden");
  if (!result.ok) throw new Error("not saved");
  expect(loadMarks()).toHaveLength(2);
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual(before);
});

test("undo of a removed mark restores it", () => {
  const before = [mark("applied", NOW - 1, "a"), mark("hidden", NOW - 2, "b")];
  put(...before);
  const result = removeMark(mark("applied", 0, "b"));
  if (!result.ok) throw new Error("not saved");
  expect(loadMarks()).toEqual([before[0]]);
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual(before);
});

test("a late undo keeps the newer mark set in another tab", () => {
  const result = setMark(mark("applied", 0, "a"), "applied");
  if (!result.ok) throw new Error("not saved");
  const newer = mark("hidden", NOW + 5, "a");
  put(newer);
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual([newer]);
});

test("a late undo of a removal keeps the newer mark set in another tab", () => {
  put(mark("applied", NOW - 1, "a"));
  const result = removeMark(mark("applied", 0, "a"));
  if (!result.ok) throw new Error("not saved");
  const newer = mark("later", NOW + 5, "a");
  put(newer);
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual([newer]);
});
