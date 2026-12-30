// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACCOUNT_KEY, forgetMarks, syncMarks } from "@/marks/account";
import { loadMarks, saveMarks } from "@/marks/browser";
import type { Mark } from "@/marks/marks";
import { isMarkOp, type MarkOp } from "@/marks/merge";
import { removeMark, setMark, undoMark, useAccountSync } from "@/marks/use-marks";

const owner = "42";
const mark = (kind: Mark["kind"], at: number, ...keys: string[]): Mark => ({
  kind,
  at,
  keys,
  title: "Developer",
  company: "Acme",
  url: "https://example.com/1",
});
const reply = (...marks: Mark[]) =>
  Response.json({ marks: marks.map((item) => ({ ...item, changed: item.at })) });
const put = (id: string, queue: MarkOp[] = []) =>
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner: id, queue }));
const state = () => JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null");

function pendingReply() {
  let resolve!: (response: Response) => void;
  const response = new Promise<Response>((done) => {
    resolve = done;
  });
  return { response, resolve };
}

beforeEach(() => {
  forgetMarks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("one browser syncs one page at a time, so an old answer cannot replace a newer one", async () => {
  let tail = Promise.resolve<unknown>(undefined);
  vi.stubGlobal("navigator", {
    locks: {
      request(_name: string, work: () => Promise<unknown>) {
        const result = tail.then(work);
        tail = result.catch(() => {});
        return result;
      },
    },
  });
  put(owner);
  vi.resetModules();
  const other = await import("@/marks/account");
  const slow = pendingReply();
  const first = syncMarks(owner, () => slow.response);
  const added = mark("hidden", Date.now(), "a");
  const send = vi.fn<typeof fetch>(async () => reply(added));
  const second = other.syncMarks(owner, send);
  await new Promise((done) => setTimeout(done, 20));
  expect(send).not.toHaveBeenCalled();
  slow.resolve(reply());
  expect(await first).toBe("synced");
  expect(await second).toBe("synced");
  expect(loadMarks()).toEqual([added]);
});

test.each([null, "7"])("a page left open changes nothing after the owner became %s", async (id) => {
  const theirs = mark("hidden", 5, "b");
  if (id !== null) put(id, [{ time: 5, keys: theirs.keys, mark: theirs }]);
  saveMarks([theirs], Date.now());
  const before = [state(), loadMarks()];
  const send = vi.fn<typeof fetch>(async () => reply());
  expect(await syncMarks(owner, send, false)).toBe("signed-out");
  expect(send).not.toHaveBeenCalled();
  expect([state(), loadMarks()]).toEqual(before);
});

test("the page takes the browser over only on load and asks the server again when it lost it", async () => {
  const send = vi.fn<typeof fetch>(async () => reply());
  vi.stubGlobal("fetch", send);
  const refresh = vi.fn();
  await act(async () => {
    renderHook(() => useAccountSync(owner, refresh));
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(state()).toEqual({ owner, queue: [] });
  expect(refresh).not.toHaveBeenCalled();
  forgetMarks();
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(state()).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("a first sync refused by the server leaves the marks without an owner", async () => {
  const guest = mark("applied", 5, "a");
  saveMarks([guest], Date.now());
  expect(await syncMarks(owner, async () => new Response(null, { status: 401 }))).toBe(
    "signed-out",
  );
  expect(state()).toBeNull();
  expect(loadMarks()).toEqual([guest]);
});

test("undo works after the server joined more rows and moved the time back", async () => {
  put(owner);
  const result = setMark(mark("hidden", 0, "x"), "hidden");
  if (!result.ok || result.change.after === undefined) throw new Error("not saved");
  const joined = { ...result.change.after, keys: ["x", "y"], at: result.change.after.at - 50 };
  expect(await syncMarks(owner, async () => reply(joined))).toBe("synced");
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual([]);
  expect(state().queue).toEqual([{ time: expect.any(Number), keys: ["x", "y"], mark: null }]);
});

test("undo never puts one user's mark into the account of the next one", () => {
  put(owner);
  saveMarks([mark("applied", 5, "a")], Date.now());
  const result = removeMark(mark("applied", 5, "a"));
  if (!result.ok) throw new Error("not saved");
  put("7");
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual([]);
  expect(state()).toEqual({ owner: "7", queue: [] });
});

test("text the database refuses never gets into the queue", () => {
  const good = mark("hidden", 5, "a");
  const op = { time: 5, keys: good.keys, mark: good };
  expect(isMarkOp(op)).toBe(true);
  for (const field of ["title", "company", "url"] as const) {
    expect(isMarkOp({ ...op, mark: { ...good, [field]: `${good[field]}\u0000` } })).toBe(false);
  }
  expect(isMarkOp({ time: 5, keys: ["a\u0000"], mark: null })).toBe(false);
});

test("a broken change saved earlier does not block the good ones", async () => {
  const good = mark("hidden", 5, "a");
  const op = { mark: good, keys: good.keys, time: 5 };
  const broken = { ...op, keys: ["a\u0000"] };
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner, queue: [broken, op] }));
  const send = vi.fn<typeof fetch>(async () => reply(good));
  expect(await syncMarks(owner, send)).toBe("synced");
  expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ owner, ops: [op] });
  expect(state().queue).toEqual([]);
});

test("a change made during the first sign-in can still be undone", async () => {
  const result = setMark(mark("hidden", 0, "a"), "hidden");
  if (!result.ok || result.change.after === undefined) throw new Error("not saved");
  const { after } = result.change;
  expect(await syncMarks(owner, async () => reply(after))).toBe("synced");
  expect(undoMark(result.change)).toBe(true);
  expect(loadMarks()).toEqual([]);
});
