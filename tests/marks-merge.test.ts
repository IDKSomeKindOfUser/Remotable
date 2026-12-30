import { expect, it } from "vitest";
import { LATER_MS, type Mark, type MarkKind } from "@/marks/marks";
import {
  activeRows,
  applyOps,
  isMarkOp,
  MARKS_MAX,
  type MarkOp,
  type MarkRow,
  OPS_MAX,
  REMOVED_MS,
  toMarks,
} from "@/marks/merge";

const now = Date.UTC(2026, 11, 30);
const day = 86_400_000;

function set(keys: string[], time: number, kind: MarkKind = "applied", at = time) {
  const mark: Mark = {
    keys,
    kind,
    at,
    title: "Engineer",
    company: "Example",
    url: "https://example.org/job",
  };
  return { keys, time, mark };
}

function row(op: ReturnType<typeof set>): MarkRow {
  return { ...op.mark, changed: op.time };
}

function removed(keys: string[], time: number): MarkRow {
  return { keys, kind: "removed", at: time, changed: time, title: "", company: "", url: "" };
}

it("uses the request, retention and row limits from the contract", () => {
  expect([OPS_MAX, MARKS_MAX, REMOVED_MS]).toEqual([500, 3000, 90 * day]);
});

it("accepts inclusive limits, zero and fractional times, and empty text", () => {
  const keys = Array.from({ length: 200 }, (_, i) => String(i).padStart(250, "x"));
  const op = set(keys, 0, "later", 0.5);
  expect(
    isMarkOp({
      ...op,
      mark: {
        ...op.mark,
        keys: [...keys],
        title: "x".repeat(500),
        company: "x".repeat(500),
        url: `http://${"x".repeat(1993)}`,
      },
    }),
  ).toBe(true);
  expect(isMarkOp({ keys: [" "], time: 0.5, mark: null })).toBe(true);
  expect(isMarkOp({ ...op, mark: { ...op.mark, title: "", company: "", at: 0 } })).toBe(true);
});

const valid = set(["a", "b"], 1);
it.each([
  ["null", null],
  ["missing mark", { keys: ["a"], time: 1 }],
  ["negative time", { ...valid, time: -1 }],
  ["infinite time", { ...valid, time: Infinity }],
  ["NaN time", { ...valid, time: NaN }],
  ["string time", { ...valid, time: "1" }],
  ["no keys", set([], 1)],
  [
    "too many keys",
    set(
      Array.from({ length: 201 }, (_, i) => String(i)),
      1,
    ),
  ],
  ["empty key", set([""], 1)],
  ["long key", set(["x".repeat(251)], 1)],
  ["non-string key", { ...valid, keys: [1], mark: null }],
  ["duplicate", set(["a", "a"], 1)],
  ["reordered keys", { ...valid, mark: { ...valid.mark, keys: ["b", "a"] } }],
  ["removed kind", { ...valid, mark: { ...valid.mark, kind: "removed" } }],
  ["long title", { ...valid, mark: { ...valid.mark, title: "x".repeat(501) } }],
  ["long company", { ...valid, mark: { ...valid.mark, company: "x".repeat(501) } }],
  ["bad protocol", { ...valid, mark: { ...valid.mark, url: "ftp://example.org" } }],
  ["long URL", { ...valid, mark: { ...valid.mark, url: `https://${"x".repeat(1993)}` } }],
  ["negative at", set(["a"], 1, "hidden", -1)],
  ["infinite at", set(["a"], 1, "hidden", Infinity)],
  ["NaN at", set(["a"], 1, "hidden", NaN)],
])("rejects invalid operation: %s", (_, value) => {
  expect(isMarkOp(value)).toBe(false);
});

it.each(["set", "remove"])("blocks the whole %s when even one related row is newer", (action) => {
  const rows = [row(set(["a"], now - 2)), removed(["b"], now)];
  const op = set(["a", "b", "c"], now - 1);
  expect(applyOps(rows, [action === "set" ? op : { ...op, mark: null }], now)).toEqual(rows);
});

it("breaks ties in input order and repeats the batch without changing its result", () => {
  const time = now - 1;
  const hide = set(["a"], time, "hidden");
  const clear = { keys: ["a"], time, mark: null };
  const save = set(["a"], time);
  const batch = [hide, clear, save];
  const result = applyOps([], batch, now);
  expect(result).toEqual([row(save)]);
  expect(applyOps(result, batch, now)).toEqual(result);
  expect(applyOps([], [save, clear], now)).toEqual([removed(["a"], time)]);
});

it("clamps each future timestamp independently", () => {
  const ops = [
    set(["a"], now + 10, "hidden", now - 4),
    set(["b"], now - 3, "applied", now + 5),
    { keys: ["c"], time: now + 2, mark: null },
  ];
  expect(applyOps([], ops, now)).toEqual(
    expect.arrayContaining([
      row(set(["a"], now, "hidden", now - 4)),
      row(set(["b"], now - 3, "applied", now)),
      removed(["c"], now),
    ]),
  );
});

it("joins live keys in order, shrinks tombstones and preserves both inputs", () => {
  const rows = [
    row(set(["a", "b", "c"], now - 3)),
    row(set(["d", "e"], now - 2, "hidden")),
    removed(["f", "g", "h"], now - 1),
    removed(["i"], now - 1),
  ];
  const op = set(["d", "b", "f", "i", "j"], now, "later");
  const ops = [op];
  const original = structuredClone({ rows, ops });
  const result = applyOps(rows, ops, now);
  expect(result).toHaveLength(2);
  expect(result).toEqual(
    expect.arrayContaining([
      { ...row(op), keys: ["d", "b", "f", "i", "j", "a", "c", "e"] },
      removed(["g", "h"], now - 1),
    ]),
  );
  expect({ rows, ops }).toEqual(original);
});

it("removing a card joins the whole live and removed rows into one blank tombstone", () => {
  const rows = [row(set(["a", "b"], now - 1)), removed(["c", "d"], now - 1)];
  expect(applyOps(rows, [{ time: now, keys: ["b", "d", "e"], mark: null }], now)).toEqual([
    removed(["b", "d", "e", "a", "c"], now),
  ]);
});

it("undo splits a joined card and restores the original display times", () => {
  const a = set(["a"], 21, "applied", 5);
  const b = set(["b"], 22, "later", 6);
  const batch = [{ time: 20, keys: ["a", "b"], mark: null }, a, b];
  const result = applyOps([row(set(["a", "b"], 10, "hidden"))], batch, 22);
  expect(result).toHaveLength(2);
  expect(result).toEqual(expect.arrayContaining([row(a), row(b)]));
  expect(applyOps(result, batch, 22)).toEqual(result);
});

it("prunes at the exact boundaries after processing all operations", () => {
  const later = now - LATER_MS;
  const cutoff = now - REMOVED_MS;
  const rows = [
    removed(["gone"], cutoff),
    removed(["kept"], cutoff + 1),
    row(set(["expired"], now, "later", later)),
    row(set(["fresh"], now, "later", later + 1)),
    row(set(["old"], 1, "hidden")),
    row(set(["joined", "extra"], later, "later")),
  ];
  const result = applyOps(rows, [set(["joined"], now)], now);
  expect(result).toHaveLength(4);
  expect(result).toEqual(
    expect.arrayContaining([rows[1], rows[3], rows[4], row(set(["joined", "extra"], now))]),
  );
});

it("prunes before the cap and evicts by changed rather than at", () => {
  const rows = Array.from({ length: MARKS_MAX }, (_, i) => row(set([String(i)], now - 4000 + i)));
  rows.push(removed(["expired"], now - REMOVED_MS));
  const restored = set(["restored"], now, "applied", 1);
  const result = applyOps(rows, [restored], now);
  expect(result).toHaveLength(MARKS_MAX);
  expect(result).toContainEqual(row(restored));
  expect(result.map((r: MarkRow) => r.keys[0]).sort()).toEqual(
    [...rows.slice(1, MARKS_MAX).map((r) => r.keys[0]), "restored"].sort(),
  );
});

it("projects active rows and sorts plain marks by at, keeping changed only on rows", () => {
  const first = set(["a"], now, "hidden", 1);
  const second = set(["b"], now - 1, "later", 2);
  const rows = [row(first), removed(["c"], now), row(second)];
  expect(activeRows(rows)).toEqual([row(first), row(second)]);
  expect(toMarks(rows)).toStrictEqual([second.mark, first.mark]);
});

it("keeps disjoint keys at every step of a seeded 300-operation run", () => {
  let seed = 165;
  function random(limit: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  }
  let rows: MarkRow[] = [];
  const ops: MarkOp[] = [];
  for (let i = 0; i < 300; i++) {
    const keys = [...new Set([String(random(60)), String(random(60))])];
    const time = now - random(100);
    const op = random(3) === 0 ? { keys, time, mark: null } : set(keys, time);
    ops.push(op);
    rows = applyOps(rows, [op], now);
    const all = rows.flatMap((r) => r.keys);
    expect(new Set(all).size).toBe(all.length);
  }
  const batch = applyOps([], ops, now);
  expect(batch).toHaveLength(rows.length);
  expect(batch).toEqual(expect.arrayContaining(rows));
});
