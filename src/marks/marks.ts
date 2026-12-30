/** What a visitor did with a job. One card carries one mark at most. */
export type MarkKind = "applied" | "later" | "hidden";

export type Mark = {
  kind: MarkKind;
  /** When the mark was set, in milliseconds. */
  at: number;
  /** Every row of the card, the main one first; see markKey. */
  keys: string[];
  /** Kept with the mark, so the list works after the job leaves the site. */
  title: string;
  company: string;
  url: string;
};

/** Tells the server which jobs to leave out of the feed. */
export const HIDDEN_COOKIE = "remotable_hidden";

/** Browsers drop cookies over 4096 bytes, name and options included. */
export const COOKIE_MAX = 3000;

export const LATER_MS = 7 * 86_400_000;
const KINDS: MarkKind[] = ["applied", "later", "hidden"];

export function markKey(source: string, externalId: string): string {
  return `${source}:${externalId}`;
}

export function sharesKey(mark: Mark, keys: string[]): boolean {
  return mark.keys.some((key) => keys.includes(key));
}

export function findMark(marks: Mark[], keys: string[]): Mark | undefined {
  return marks.find((mark) => sharesKey(mark, keys));
}

export function withoutMark(marks: Mark[], keys: string[]): Mark[] {
  return marks.filter((mark) => !sharesKey(mark, keys));
}

/** Puts the mark first. It replaces the marks of the same card and takes over their rows. */
export function withMark(marks: Mark[], mark: Mark): Mark[] {
  const replaced = marks.filter((other) => sharesKey(other, mark.keys));
  const keys = [...new Set([...mark.keys, ...replaced.flatMap((other) => other.keys)])];
  return [{ ...mark, keys }, ...withoutMark(marks, mark.keys)];
}

/** Drops the postponed jobs whose 7 days are over: they are back in the feed. */
export function activeMarks(marks: Mark[], now: number): Mark[] {
  return marks.filter((mark) => mark.kind !== "later" || mark.at + LATER_MS > now);
}

export function isMark(value: unknown): value is Mark {
  if (value === null || typeof value !== "object") return false;
  const mark = value as Record<string, unknown>;
  return (
    KINDS.includes(mark.kind as MarkKind) &&
    Number.isFinite(mark.at) &&
    Array.isArray(mark.keys) &&
    mark.keys.length > 0 &&
    mark.keys.every((key) => typeof key === "string") &&
    typeof mark.title === "string" &&
    typeof mark.company === "string" &&
    typeof mark.url === "string" &&
    /^https?:\/\//i.test(mark.url)
  );
}

/** Reads saved marks. Broken records are skipped, broken text gives an empty list. */
export function parseMarks(raw: string | null): Mark[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isMark) : [];
  } catch {
    return [];
  }
}

/** A short stable hash (cyrb53), so hundreds of jobs fit in one cookie. */
function shortHash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & b) + (a >>> 0);
  return (hash % 36 ** 7).toString(36);
}

/**
 * The cookie text: `hash` for a hidden job, `hash~time` for a postponed one, where
 * the time is its return in base 36. Only the main row of a card is written. When
 * the marks do not fit, the oldest are left out and the browser hides those cards.
 */
export function encodeHidden(marks: Mark[], now: number): string {
  let text = "";
  const away = activeMarks(marks, now)
    .filter((mark) => mark.kind !== "applied")
    .sort((a, b) => b.at - a.at);
  for (const mark of away) {
    const hash = shortHash(mark.keys[0] ?? "");
    const part = mark.kind === "later" ? `${hash}~${(mark.at + LATER_MS).toString(36)}` : hash;
    const next = text === "" ? part : `${text}.${part}`;
    if (next.length > COOKIE_MAX) break;
    text = next;
  }
  return text;
}

/** Reads the cookie on the server. Anything unreadable hides nothing. */
export function parseHidden(value: string | undefined, now: number): (key: string) => boolean {
  const hashes = new Set<string>();
  for (const part of (value ?? "").split(".")) {
    const [hash = "", until, ...rest] = part.split("~");
    if (!/^[a-z0-9]{1,7}$/.test(hash) || rest.length > 0) continue;
    if (until === undefined || Number.parseInt(until, 36) > now) hashes.add(hash);
  }
  return (key) => hashes.size > 0 && hashes.has(shortHash(key));
}
