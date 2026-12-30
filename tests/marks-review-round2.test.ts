// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACCOUNT_KEY, forgetMarks } from "@/marks/account";
import { MARKS_KEY } from "@/marks/browser";
import type { Mark } from "@/marks/marks";
import { setMark, useAccountSync } from "@/marks/use-marks";

const mark = (kind: Mark["kind"], at: number, ...keys: string[]): Mark => ({
  kind,
  at,
  keys,
  title: `Job ${at}`,
  company: "Acme",
  url: "https://example.com/job",
});
const op = (mark: Mark) => ({ keys: mark.keys, mark, time: mark.at });

beforeEach(() => forgetMarks());

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("a page whose first sync still waits for the lock cannot write into another account", async () => {
  // The lock is held by another tab, so the sync of this page never starts.
  vi.stubGlobal("navigator", { locks: { request: () => new Promise(() => {}) } });
  const theirs = mark("applied", Date.now() - 1, "b");
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner: "2", queue: [op(theirs)] }));
  localStorage.setItem(MARKS_KEY, JSON.stringify([theirs]));
  const before = [localStorage.getItem(ACCOUNT_KEY), localStorage.getItem(MARKS_KEY)];
  renderHook(() => useAccountSync("1", vi.fn()));
  await act(async () => {});
  expect(setMark(mark("applied", Date.now(), "a"), "hidden")).toEqual({ ok: false });
  expect([localStorage.getItem(ACCOUNT_KEY), localStorage.getItem(MARKS_KEY)]).toEqual(before);
});
