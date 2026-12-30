import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACCOUNT_KEY, forgetMarks, saveWithOps, syncMarks } from "@/marks/account";
import { loadMarks, MARKS_KEY, saveMarks } from "@/marks/browser";
import { HIDDEN_COOKIE, type Mark } from "@/marks/marks";
import type { MarkOp, MarkRow } from "@/marks/merge";
import { removeMark, setMark, undoMark } from "@/marks/use-marks";

const NOW = Date.UTC(2026, 11, 30, 12);
const owner = "42";
const saved = new Map<string, string>();
const writes: string[] = [];
let failWrite: string | undefined;
let cookie = "";

function mark(kind: Mark["kind"], at: number, ...keys: string[]): Mark {
  return { kind, at, keys, title: "Developer", company: "Acme", url: "https://example.com/1" };
}

const old = mark("applied", NOW - 2, "a");
const recent = mark("hidden", NOW - 1, "b");
const change = (mark: Mark) => ({ mark, keys: mark.keys });
const op = (mark: Mark, time = mark.at): MarkOp => ({ ...change(mark), time });
const row = (mark: Mark): MarkRow => ({ ...mark, changed: mark.at });
const reply = (...marks: Mark[]) => Response.json({ marks: marks.map(row) });
const state = () => JSON.parse(saved.get(ACCOUNT_KEY) ?? "null");
const put = (queue: MarkOp[] = [], id = owner) =>
  saved.set(ACCOUNT_KEY, JSON.stringify({ owner: id, queue }));

function pendingReply() {
  let resolve!: (response: Response) => void;
  const response = new Promise<Response>((done) => {
    resolve = done;
  });
  return { response, resolve };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  saved.clear();
  writes.length = 0;
  failWrite = undefined;
  cookie = "";
  vi.stubGlobal("fetch", () => {
    throw new Error("unexpected fetch");
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem(key: string, value: string) {
      writes.push(key);
      if (key === failWrite) throw new DOMException("full", "QuotaExceededError");
      saved.set(key, value);
    },
    removeItem: (key: string) => saved.delete(key),
  });
  vi.stubGlobal("document", {
    get cookie() {
      return cookie;
    },
    set cookie(text: string) {
      cookie = text.includes("Max-Age=0") ? "" : (text.split("; ")[0] ?? "");
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a visitor saves marks without creating an account queue", () => {
  expect(ACCOUNT_KEY).toBe("remotable_marks_account");
  expect(setMark(recent, "hidden").ok).toBe(true);
  expect(loadMarks()).toEqual([{ ...recent, at: NOW }]);
  expect(saved.has(ACCOUNT_KEY)).toBe(false);
});

test.each([
  undefined,
  "{oops",
  '{"owner":"7","queue":null}',
])("first sign-in with state %s uploads local marks oldest first", async (raw) => {
  if (raw !== undefined) saved.set(ACCOUNT_KEY, raw);
  saveMarks([recent, old], NOW);
  const send = vi.fn<typeof fetch>(async () => reply(old, recent));
  expect(await syncMarks(owner, send)).toBe("synced");
  const body = JSON.stringify({ owner, ops: [op(old), op(recent)] });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    "/marks",
    expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      body,
    }),
  );
  expect(new Headers(send.mock.calls[0]?.[1]?.headers).get("Content-Type")).toBe(
    "application/json",
  );
  expect(state()).toEqual({ owner, queue: [] });
  expect(loadMarks()).toEqual([recent, old]);
});

test("a different owner drops the old marks and queue before sending", async () => {
  put([op(recent)], "7");
  saveMarks([recent], NOW);
  const send = vi.fn<typeof fetch>(async () => {
    expect(loadMarks()).toEqual([]);
    expect(state()).toEqual({ owner, queue: [] });
    return reply(old);
  });
  expect(await syncMarks(owner, send)).toBe("synced");
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ owner, ops: [] });
  expect(loadMarks()).toEqual([old]);
  expect(cookie).toBe("");
});

test("a new edit during a request stays queued and overrides the server answer", async () => {
  put([op(old)]);
  saveMarks([old], NOW);
  const pending = pendingReply();
  const send = vi.fn<typeof fetch>(() => pending.response);
  const sync = syncMarks(owner, send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ owner, ops: [op(old)] });
  // waitFor moves the fake clock.
  const edited = mark("hidden", Date.now(), "a");
  expect(setMark(old, "hidden").ok).toBe(true);
  pending.resolve(reply(old, recent));
  expect(await sync).toBe("synced");
  expect(send).toHaveBeenCalledTimes(1);
  expect(state()).toEqual({ owner, queue: [op(edited)] });
  expect(loadMarks()).toEqual([edited, recent]);
});

test("a reply for the previous owner cannot overwrite the new owner's marks", async () => {
  put([op(old)]);
  const pending = pendingReply();
  const send = vi.fn<typeof fetch>(() => pending.response);
  const sync = syncMarks(owner, send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  put([op(recent)], "7");
  saveMarks([recent], NOW);
  pending.resolve(reply(old));
  expect(await sync).toBe("failed");
  expect(state()).toEqual({ owner: "7", queue: [op(recent)] });
  expect(loadMarks()).toEqual([recent]);
});

test.each(["synced", "failed"])("501 operations in two batches, last result %s", async (result) => {
  const marks = Array.from({ length: 501 }, (_, i) => mark("applied", NOW - 502 + i, String(i)));
  const queue = marks.map((item) => op(item));
  put(queue);
  const before = marks.slice().reverse();
  saveMarks(before, NOW);
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(reply(...marks.slice(0, 500)))
    .mockResolvedValueOnce(
      result === "synced" ? reply(...marks, recent) : new Response(null, { status: 500 }),
    );
  expect(await syncMarks(owner, send)).toBe(result);
  expect(send).toHaveBeenCalledTimes(2);
  const parts = [queue.slice(0, 500), queue.slice(500)];
  for (const [index, ops] of parts.entries()) {
    const init = send.mock.calls[index]?.[1];
    expect(JSON.parse(String(init?.body))).toEqual({ owner, ops });
    expect(init?.keepalive ?? false).toBe(index === 1);
  }
  expect(state()).toEqual({ owner, queue: result === "synced" ? [] : parts[1] });
  expect(loadMarks()).toEqual(result === "synced" ? [recent, ...before] : before);
});

test.each([
  ["401", "signed-out", () => new Response(null, { status: 401 })],
  ["500", "failed", () => new Response(null, { status: 500 })],
  ["invalid JSON", "failed", () => new Response("{")],
  ["bad rows", "failed", () => Response.json({ marks: [old] })],
  [
    "network",
    "failed",
    () => {
      throw new TypeError("offline");
    },
  ],
] as const)("%s preserves both saved values", async (_case, result, response) => {
  put([op(recent)]);
  saveMarks([recent], NOW);
  const before = new Map(saved);
  expect(await syncMarks(owner, async () => response())).toBe(result);
  expect(saved).toEqual(before);
});

test("overlapping callers wait and share exactly one extra run", async () => {
  put([op(old)]);
  const first = pendingReply();
  const second = pendingReply();
  const send = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(first.response)
    .mockReturnValueOnce(second.response)
    .mockResolvedValue(reply());
  const running = syncMarks(owner, send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const waiting = [syncMarks(owner, send), syncMarks(owner, send), syncMarks(owner, send)];
  await Promise.resolve();
  expect(send).toHaveBeenCalledTimes(1);
  first.resolve(reply(old));
  expect(await running).toBe("synced");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  expect(JSON.parse(String(send.mock.calls[1]?.[1]?.body))).toEqual({ owner, ops: [] });
  second.resolve(new Response(null, { status: 401 }));
  expect(await Promise.all(waiting)).toEqual(["signed-out", "signed-out", "signed-out"]);
  expect(send).toHaveBeenCalledTimes(2);
});

test.each(["queue", "marks"])("failed %s write restores both values", (which) => {
  put([op(old)]);
  saveMarks([old], NOW);
  const before = new Map(saved);
  writes.length = 0;
  failWrite = which === "queue" ? ACCOUNT_KEY : MARKS_KEY;
  expect(saveWithOps([recent], [change(recent)], NOW)).toBe(false);
  expect(writes.slice(0, which === "queue" ? 1 : 2)).toEqual(
    which === "queue" ? [ACCOUNT_KEY] : [ACCOUNT_KEY, MARKS_KEY],
  );
  expect(saved).toEqual(before);
  expect(cookie).toBe("");
});

test("undo queues a removal and each original mark with increasing times even after clock rollback", () => {
  saveMarks([old, recent], NOW);
  put([op(old, NOW + 5)]);
  const joined = mark("hidden", NOW, "a", "b");
  const result = setMark(joined, "hidden");
  if (!result.ok) throw new Error("not saved");
  expect(undoMark(result.change)).toBe(true);
  expect(state().queue).toEqual([
    op(old, NOW + 5),
    op(joined, NOW + 6),
    { time: NOW + 7, keys: joined.keys, mark: null },
    op(old, NOW + 8),
    op(recent, NOW + 9),
  ]);
  expect(loadMarks()).toEqual([recent, old]);
});

test("removal includes all replaced keys and the extra card keys", () => {
  put();
  saveMarks([mark("hidden", NOW, "a", "b")], NOW);
  expect(removeMark(mark("applied", NOW, "a", "c")).ok).toBe(true);
  expect(state().queue).toEqual([
    { time: NOW, keys: expect.arrayContaining(["a", "b", "c"]), mark: null },
  ]);
  expect(state().queue[0].keys).toHaveLength(3);
});

test("only queued keys are truncated and an invalid operation stays local", () => {
  put();
  const keys = Array.from({ length: 201 }, (_, i) => String(i));
  const wide = mark("hidden", NOW, ...keys);
  const invalid = { ...old, title: "x".repeat(501) };
  expect(saveWithOps([wide, invalid], [change(wide), change(invalid)], NOW)).toBe(true);
  expect(loadMarks()).toEqual([wide, invalid]);
  expect(state().queue).toEqual([op({ ...wide, keys: keys.slice(0, 200) })]);
});

test("only the newest 3000 operations survive an append", () => {
  const queue = Array.from({ length: 3000 }, (_, i) => op(old, NOW - 3000 + i));
  put(queue);
  expect(saveWithOps([recent], [change(recent)], NOW)).toBe(true);
  expect(state().queue).toEqual([...queue.slice(1), op(recent, NOW)]);
});

test("forgetting clears both keys and the hidden cookie", () => {
  put([op(recent)]);
  saveMarks([recent], NOW);
  expect(cookie).toContain(HIDDEN_COOKIE);
  forgetMarks();
  expect(saved.size).toBe(0);
  expect(cookie).toBe("");
});

test("forgetting never throws when storage and cookies are blocked", () => {
  const blocked = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  vi.stubGlobal("localStorage", { removeItem: blocked, setItem: blocked });
  vi.stubGlobal("document", {
    set cookie(_text: string) {
      blocked();
    },
  });
  expect(forgetMarks).not.toThrow();
});
