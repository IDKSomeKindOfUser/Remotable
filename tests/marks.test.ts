import { describe, expect, test } from "vitest";
import {
  activeMarks,
  COOKIE_MAX,
  encodeHidden,
  findMark,
  type Mark,
  markKey,
  parseHidden,
  parseMarks,
  withMark,
  withoutMark,
} from "@/marks/marks";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 30, 12);

function mark(id: string, over: Partial<Mark> = {}): Mark {
  return {
    kind: "hidden",
    at: NOW,
    keys: [markKey("himalayas", id)],
    title: `Job ${id}`,
    company: "Acme",
    url: `https://example.com/${id}`,
    ...over,
  };
}

const key = (id: string) => markKey("himalayas", id);

describe("list of marks", () => {
  test("a new mark goes first and the input stays as it was", () => {
    const before = [mark("1")];
    const after = withMark(before, mark("2"));
    expect(after.map((item) => item.title)).toEqual(["Job 2", "Job 1"]);
    expect(before).toHaveLength(1);
  });

  test("a second mark on the same card replaces the first one", () => {
    const after = withMark([mark("1", { kind: "later" })], mark("1", { kind: "applied" }));
    expect(after).toHaveLength(1);
    expect(after[0]?.kind).toBe("applied");
  });

  test("a card is the same when only one of its rows matches, and no key is lost", () => {
    const wide = mark("1", { keys: [key("1"), key("2")] });
    const after = withMark([wide], mark("2", { kind: "applied", keys: [key("2"), key("3")] }));
    expect(after).toHaveLength(1);
    expect(after[0]?.keys).toEqual([key("2"), key("3"), key("1")]);
  });

  test("finds and removes a mark by any row of the card", () => {
    const marks = [mark("1", { keys: [key("1"), key("2")] }), mark("3")];
    expect(findMark(marks, [key("9"), key("2")])?.title).toBe("Job 1");
    expect(findMark(marks, [key("9")])).toBeUndefined();
    expect(withoutMark(marks, [key("2")]).map((item) => item.title)).toEqual(["Job 3"]);
  });

  test("the same number in two sources is two different jobs", () => {
    expect(findMark([mark("1")], [markKey("wwr", "1")])).toBeUndefined();
  });
});

describe("postponed jobs come back", () => {
  test("a postponed job is active for 7 days, the other marks do not expire", () => {
    const marks = [
      mark("fresh", { kind: "later", at: NOW - 7 * DAY + 1 }),
      mark("due", { kind: "later", at: NOW - 7 * DAY }),
      mark("old", { kind: "hidden", at: NOW - 300 * DAY }),
      mark("sent", { kind: "applied", at: NOW - 300 * DAY }),
    ];
    expect(activeMarks(marks, NOW).map((item) => item.title)).toEqual([
      "Job fresh",
      "Job old",
      "Job sent",
    ]);
  });
});

describe("reading saved marks", () => {
  test("reads back what was saved", () => {
    const marks = [mark("1"), mark("2", { kind: "applied" })];
    expect(parseMarks(JSON.stringify(marks))).toEqual(marks);
  });

  test.each([
    ["nothing", null],
    ["broken text", "{oops"],
    ["not a list", '{"kind":"hidden"}'],
    ["null", "null"],
  ])("%s gives an empty list", (_, raw) => {
    expect(parseMarks(raw)).toEqual([]);
  });

  test("skips broken records and keeps the good ones", () => {
    const good = mark("1");
    const raw = JSON.stringify([
      null,
      5,
      { ...good, kind: "liked" },
      { ...good, at: "yesterday" },
      { ...good, keys: [] },
      { ...good, keys: "himalayas:1" },
      { ...good, title: 7 },
      { ...good, url: "javascript:alert(1)" },
      good,
    ]);
    expect(parseMarks(raw)).toEqual([good]);
  });
});

describe("the cookie for the server", () => {
  test("covers hidden and postponed jobs but not the applied ones", () => {
    const text = encodeHidden(
      [mark("1"), mark("2", { kind: "later" }), mark("3", { kind: "applied" })],
      NOW,
    );
    const away = parseHidden(text, NOW);
    expect([away(key("1")), away(key("2")), away(key("3")), away(key("4"))]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  test("the server returns a postponed job on time by itself", () => {
    const text = encodeHidden([mark("1", { kind: "later" }), mark("2")], NOW);
    const before = parseHidden(text, NOW + 7 * DAY - 1);
    const after = parseHidden(text, NOW + 7 * DAY);
    expect([before(key("1")), before(key("2"))]).toEqual([true, true]);
    expect([after(key("1")), after(key("2"))]).toEqual([false, true]);
  });

  test("a job that is already due is not written", () => {
    expect(encodeHidden([mark("1", { kind: "later", at: NOW - 8 * DAY })], NOW)).toBe("");
  });

  test("uses only characters allowed in a cookie", () => {
    const text = encodeHidden([mark("вакансия; №1", { kind: "later" }), mark("2")], NOW);
    expect(text).toMatch(/^[A-Za-z0-9.~_-]+$/);
  });

  test("keeps the newest marks when there are too many", () => {
    const marks = Array.from({ length: 2000 }, (_, index) =>
      mark(String(index), { at: NOW - index * 1000 }),
    );
    const text = encodeHidden([...marks].reverse(), NOW);
    expect(text.length).toBeLessThanOrEqual(COOKIE_MAX);
    const away = parseHidden(text, NOW);
    expect(Array.from({ length: 300 }, (_, i) => away(key(String(i)))).every(Boolean)).toBe(true);
    expect(away(key("1999"))).toBe(false);
  });

  test.each([
    undefined,
    "",
    "...",
    "~~~",
    "%E0%A4%A",
    "a~b~c",
  ])("a missing or broken cookie %j hides nothing", (raw) => {
    expect(parseHidden(raw, NOW)(key("1"))).toBe(false);
  });
});
