// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACCOUNT_KEY, forgetMarks, saveWithOps, watchPage } from "@/marks/account";
import type { Mark } from "@/marks/marks";

const mark: Mark = {
  kind: "applied",
  at: 1,
  keys: ["a"],
  title: "Job",
  company: "Acme",
  url: "https://example.com/job",
};

beforeEach(() => forgetMarks());
afterEach(() => vi.restoreAllMocks());

test("a change checked against one account is never queued for another", () => {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner: "1", queue: [] }));
  const release = watchPage("1");
  const read = localStorage.getItem.bind(localStorage);
  let swapped = false;
  // Another tab takes the browser over right after the first read of the owner.
  vi.spyOn(localStorage, "getItem").mockImplementation((key) => {
    const value = read(key);
    if (key === ACCOUNT_KEY && !swapped) {
      swapped = true;
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner: "2", queue: [] }));
    }
    return value;
  });

  saveWithOps([mark], [{ mark, keys: mark.keys }], 1);

  const stored = JSON.parse(read(ACCOUNT_KEY) ?? "null");
  expect(swapped).toBe(true);
  expect(stored.owner === "2" ? stored.queue : []).toEqual([]);
  release();
});
