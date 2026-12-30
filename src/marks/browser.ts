import { encodeHidden, HIDDEN_COOKIE, type Mark, parseMarks } from "./marks";

/** Browser storage key for the marks of a visitor. */
export const MARKS_KEY = "remotable_marks";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/** The text of the cookie with the hidden jobs. */
export function readCookie(): string {
  const start = `${HIDDEN_COOKIE}=`;
  const found = document.cookie.split("; ").find((part) => part.startsWith(start));
  return found?.slice(start.length) ?? "";
}

function writeCookie(text: string): void {
  const age = text === "" ? 0 : YEAR_SECONDS;
  // biome-ignore lint/suspicious/noDocumentCookie: the server reads this cookie on the next request
  document.cookie = `${HIDDEN_COOKIE}=${text}; Path=/; Max-Age=${age}; SameSite=Lax`;
}

/** Never throws. */
export function clearHiddenCookie(): void {
  try {
    writeCookie("");
  } catch {
    // Blocked cookies hide nothing.
  }
}

/** The marks kept in this browser, or null when the storage cannot be read. */
export function loadMarks(): Mark[] | null {
  try {
    return parseMarks(localStorage.getItem(MARKS_KEY));
  } catch {
    return null;
  }
}

/** Saves the marks. Returns false and changes nothing when storage is blocked or full. */
export function saveMarks(marks: Mark[], now: number): boolean {
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(marks));
  } catch {
    return false;
  }
  writeCookie(encodeHidden(marks, now));
  return true;
}

/**
 * Rewrites the cookie when it does not match the saved marks. Returns true when it
 * changed, so the page can ask the server for a fresh feed.
 */
export function syncHiddenCookie(now: number): boolean {
  const marks = loadMarks();
  if (marks === null) return false;
  const text = encodeHidden(marks, now);
  if (text === readCookie()) return false;
  writeCookie(text);
  return true;
}
