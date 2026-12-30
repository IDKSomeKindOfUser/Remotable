// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACCOUNT_KEY, forgetMarks, syncMarks } from "@/marks/account";
import { MARKS_KEY } from "@/marks/browser";
import type { Mark } from "@/marks/marks";
import { applyOps, type MarkRow } from "@/marks/merge";
import { removeMark, setMark, undoMark, useAccountSync } from "@/marks/use-marks";

const now = Date.UTC(2026, 11, 30);
const mark = (kind: Mark["kind"], at: number, ...keys: string[]): Mark => ({
  kind,
  at,
  keys,
  title: `Job ${at}`,
  company: "Acme",
  url: "https://example.com/job",
});
const op = (mark: Mark, time = mark.at) => ({ keys: mark.keys, mark, time });
const row = (mark: Mark, changed = mark.at): MarkRow => ({ ...mark, changed });
const reply = (...marks: Mark[]) => Response.json({ marks: marks.map((item) => row(item)) });
const saved = () => ({
  account: localStorage.getItem(ACCOUNT_KEY),
  marks: localStorage.getItem(MARKS_KEY),
});

function put(owner: string, item: Mark) {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner, queue: [op(item)] }));
  localStorage.setItem(MARKS_KEY, JSON.stringify([item]));
}

function pendingReply() {
  let resolve!: (response: Response) => void;
  const response = new Promise<Response>((done) => {
    resolve = done;
  });
  return { response, resolve };
}

beforeEach(() => {
  forgetMarks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => reply()),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const card = mark("applied", now, "a");
const theirs = mark("applied", now - 1, "b");

async function openPage() {
  const refresh = vi.fn();
  const page = renderHook((owner: string | null) => useAccountSync(owner, refresh), {
    initialProps: "1" as string | null,
  });
  await act(async () => {});
  expect(saved()).toEqual({
    account: JSON.stringify({ owner: "1", queue: [] }),
    marks: "[]",
  });
  refresh.mockClear();
  return { page, refresh };
}

test.each([
  ["setMark", () => setMark(card, "hidden")],
  ["removeMark", () => removeMark(theirs)],
] as const)("%s refuses a stale page after another user takes over", async (_, change) => {
  const { refresh } = await openPage();
  put("2", theirs);
  const before = saved();
  const result = change();
  await act(async () => {});
  expect.soft(result).toEqual({ ok: false });
  expect.soft(saved()).toEqual(before);
  expect(refresh).toHaveBeenCalled();
});

test("undo of a signed-in change leaves the new owner's marks and queue untouched", async () => {
  await openPage();
  const added = setMark(card, "applied");
  if (!added.ok) throw new Error("Expected a mark to undo");
  await act(async () => {});
  put("2", theirs);
  const before = saved();
  const write = vi.spyOn(localStorage, "setItem");
  undoMark(added.change);
  await act(async () => {});
  expect(write).not.toHaveBeenCalled();
  expect(saved()).toEqual(before);
});

test("undo on a stale page cannot restore a pre-login mark into another account", async () => {
  expect(setMark(card, "applied").ok).toBe(true);
  const removed = removeMark(card);
  if (!removed.ok) throw new Error("Expected a removal to undo");
  const { refresh } = await openPage();
  put("2", theirs);
  const before = saved();
  const write = vi.spyOn(localStorage, "setItem");
  undoMark(removed.change);
  await act(async () => {});
  expect.soft(write).not.toHaveBeenCalled();
  expect.soft(saved()).toEqual(before);
  expect(refresh).toHaveBeenCalled();
});

test("setMark after sign-out leaves nothing for the next sign-in", async () => {
  const { refresh } = await openPage();
  forgetMarks();
  const result = setMark(card, "applied");
  await act(async () => {});
  expect.soft(result).toEqual({ ok: false });
  expect.soft(saved()).toEqual({ account: null, marks: null });
  expect(refresh).toHaveBeenCalled();
});

function expectGuestSave() {
  vi.spyOn(Date, "now").mockReturnValue(now);
  expect(setMark(card, "applied").ok).toBe(true);
  expect(saved()).toEqual({
    account: null,
    marks: JSON.stringify([card]),
  });
}

test.each(["guest render", "unmount"])("guest saves work after %s", async (action) => {
  const { page } = await openPage();
  forgetMarks();
  if (action === "guest render") page.rerender(null);
  else page.unmount();
  expectGuestSave();
});

test("a guest without the sync hook saves locally", () => {
  expectGuestSave();
});

test("a mark made during the first sync is saved and sent on the next request", async () => {
  const first = pendingReply();
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValue(reply(card))
    .mockReturnValueOnce(first.response);
  vi.stubGlobal("fetch", send);
  renderHook(() => useAccountSync("1", vi.fn()));
  await act(async () => {});
  expect(send).toHaveBeenCalledTimes(1);
  const result = setMark(card, "applied");
  const during = saved();
  await act(async () => first.resolve(reply()));
  if (!result.ok || !result.change.after) throw new Error("Expected a saved mark");
  const added = result.change.after;
  expect(JSON.parse(during.account ?? "null")).toEqual({ owner: "1", queue: [op(added)] });
  expect(JSON.parse(during.marks ?? "null")).toEqual([added]);
  expect(send).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(send.mock.calls[1]?.[1]?.body))).toEqual({
    owner: "1",
    ops: [op(added)],
  });
});

test("a 401 restores the previous account and marks after hiding them during takeover", async () => {
  put("1", theirs);
  const before = saved();
  const pending = pendingReply();
  const send = vi.fn(() => pending.response);
  const result = syncMarks("2", send);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const during = saved();
  pending.resolve(new Response(null, { status: 401 }));
  expect(await result).toBe("signed-out");
  expect(during.marks).toBe("[]");
  expect(saved()).toEqual(before);
});

const mergeTime = 40;

test("an older mark adds a missing key while the newer row keeps its data", () => {
  const newer = row(mark("applied", 5, "x"), 30);
  const older = op(mark("hidden", 20, "x", "y"));
  const result = applyOps([newer], [older], mergeTime);
  expect(result.map((item) => ({ ...item, keys: [...item.keys].sort() }))).toEqual([
    { ...newer, keys: ["x", "y"] },
  ]);
});

test("a mark between two changes joins both rows under the newest data", () => {
  const a = row(mark("hidden", 10, "a"));
  const b = row(mark("applied", 30, "b"));
  const bridge = op(mark("later", 20, "a", "b"));
  const result = applyOps([a, b], [bridge], mergeTime);
  expect(result.map((item) => ({ ...item, keys: [...item.keys].sort() }))).toEqual([
    { ...b, keys: ["a", "b"] },
  ]);
});

test("a newer removal blocks the entire older mark", () => {
  const removed: MarkRow = {
    kind: "removed",
    keys: ["b"],
    changed: 30,
    at: 30,
    title: "",
    company: "",
    url: "",
  };
  const rows = [row(mark("applied", 10, "a")), removed];
  expect(applyOps(rows, [op(mark("hidden", 20, "a", "b"))], mergeTime)).toEqual(rows);
});

test("an older removal leaves a newer mark intact", () => {
  const rows = [row(mark("applied", 30, "a"))];
  expect(applyOps(rows, [{ time: 20, keys: ["a", "b"], mark: null }], mergeTime)).toEqual(rows);
});

test("replaying a batch keeps the two marks separate after a removal", () => {
  const a = mark("applied", 21, "a");
  const b = mark("later", 22, "b");
  const batch = [
    op(mark("hidden", 10, "a", "b")),
    { time: 20, keys: ["a", "b"], mark: null },
    op(a),
    op(b),
  ];
  const first = applyOps([], batch, mergeTime);
  expect(first).toEqual([row(a), row(b)]);
  expect(applyOps(first, batch, mergeTime)).toEqual(first);
});
