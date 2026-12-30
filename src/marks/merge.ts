import { isMark, LATER_MS, type Mark, type MarkKind } from "./marks";

/** A mark in the account. "removed" is the trace of a mark that was taken off. */
export type MarkRow = Omit<Mark, "kind"> & {
  kind: MarkKind | "removed";
  /** When the last change was made; `at` is only the time shown to the user. */
  changed: number;
};

/** One change made in a browser; a null mark means the mark was taken off. */
export type MarkOp = { time: number; keys: string[]; mark: Mark | null };

/** Operations in one request. */
export const OPS_MAX = 500;
/** Rows kept for one user. */
export const MARKS_MAX = 3000;
/** Rows of one card. */
export const KEYS_MAX = 200;
/** How long a removal is remembered, so that another device does not bring the mark back. */
export const REMOVED_MS = 90 * 86_400_000;

const KEY_LENGTH = 250;
export const TEXT_LENGTH = 500;
const URL_LENGTH = 2000;

function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Postgres stores any text but this character. */
function isText(value: string, limit: number): boolean {
  return value.length <= limit && !value.includes("\u0000");
}

function isKeys(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= KEYS_MAX &&
    value.every((key) => typeof key === "string" && key !== "" && isText(key, KEY_LENGTH)) &&
    new Set(value).size === value.length
  );
}

export function isMarkOp(value: unknown): value is MarkOp {
  if (value === null || typeof value !== "object") return false;
  const { time, keys, mark } = value as Record<string, unknown>;
  if (!isTime(time) || !isKeys(keys)) return false;
  if (mark === null) return true;
  return (
    isMark(mark) &&
    isTime(mark.at) &&
    mark.keys.length === keys.length &&
    mark.keys.every((key, index) => key === keys[index]) &&
    isText(mark.title, TEXT_LENGTH) &&
    isText(mark.company, TEXT_LENGTH) &&
    isText(mark.url, URL_LENGTH)
  );
}

/**
 * Applies the changes in the given order. The newer change of a card wins; at an equal
 * time the operation does, so sending a batch again gives the same rows. Rows never share a key.
 */
export function applyOps(rows: MarkRow[], ops: MarkOp[], now: number): MarkRow[] {
  const live = new Set<MarkRow>();
  const byKey = new Map<string, MarkRow>();
  const add = (row: MarkRow) => {
    live.add(row);
    for (const key of row.keys) byKey.set(key, row);
  };
  const drop = (row: MarkRow) => {
    live.delete(row);
    for (const key of row.keys) byKey.delete(key);
  };
  for (const row of rows) add(row);

  for (const { keys, mark, time: sentTime } of ops) {
    const time = Math.min(sentTime, now);
    const found = new Set(keys.map((key) => byKey.get(key)));
    const related = [...live].filter((row) => found.has(row));
    if (related.some((row) => row.changed > time)) continue;

    const own = new Set(keys);
    const joined = new Set(keys);
    for (const row of related) {
      drop(row);
      if (mark !== null && row.kind === "removed") {
        const rest = row.keys.filter((key) => !own.has(key));
        if (rest.length > 0) add({ ...row, keys: rest });
      } else {
        for (const key of row.keys) joined.add(key);
      }
    }
    const all = [...joined].slice(0, KEYS_MAX);
    add(
      mark === null
        ? { kind: "removed", at: time, keys: all, title: "", company: "", url: "", changed: time }
        : { ...mark, at: Math.min(mark.at, now), keys: all, changed: time },
    );
  }

  const kept = [...live].filter(
    (row) =>
      !(row.kind === "removed" && row.changed + REMOVED_MS <= now) &&
      !(row.kind === "later" && row.at + LATER_MS <= now),
  );
  if (kept.length <= MARKS_MAX) return kept;
  return kept.sort((a, b) => b.changed - a.changed).slice(0, MARKS_MAX);
}

export function activeRows(rows: MarkRow[]): MarkRow[] {
  return rows.filter((row) => row.kind !== "removed");
}

/** The marks for the browser, the newest first. */
export function toMarks(rows: MarkRow[]): Mark[] {
  const marks: Mark[] = [];
  for (const { changed: _, kind, ...rest } of rows) {
    if (kind !== "removed") marks.push({ kind, ...rest });
  }
  return marks.sort((a, b) => b.at - a.at);
}
