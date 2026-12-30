import { clearHiddenCookie, loadMarks, MARKS_KEY, saveMarks } from "./browser";
import { isMark, type Mark } from "./marks";
import {
  applyOps,
  isMarkOp,
  KEYS_MAX,
  MARKS_MAX,
  type MarkOp,
  type MarkRow,
  OPS_MAX,
  toMarks,
} from "./merge";

/** Browser storage key: whose marks these are and the changes the account has not seen yet. */
export const ACCOUNT_KEY = "remotable_marks_account";

export type SyncResult = "synced" | "failed" | "signed-out";

type AccountState = { owner: string; queue: MarkOp[] };

/** Browsers refuse a keepalive request over 64 KB. */
const KEEPALIVE_BYTES = 60_000;
const TIMEOUT_MS = 15_000;
const LOCK = "remotable_marks_sync";

/** Null when this browser never signed in or the text is broken. */
function readState(): AccountState | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null");
    if (parsed === null || typeof parsed !== "object") return null;
    const { owner, queue } = parsed as Record<string, unknown>;
    if (typeof owner !== "string" || !Array.isArray(queue)) return null;
    // One wrong change would make the server refuse the whole request, every time.
    return { owner, queue: queue.filter(isMarkOp) };
  } catch {
    return null;
  }
}

function writeState(state: AccountState): boolean {
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function toOp(mark: Mark | null, allKeys: string[], time: number): MarkOp | null {
  const keys = allKeys.slice(0, KEYS_MAX);
  const op = { mark: mark === null ? null : { ...mark, keys }, keys, time };
  return isMarkOp(op) ? op : null;
}

/** The signed-in page that is open; claimed once this browser's marks became its user's. */
let page: { owner: string; claimed: boolean } | null = null;

/** Tells whose page is open until the returned function is called. */
export function watchPage(owner: string): () => void {
  const mine = { owner, claimed: readState()?.owner === owner };
  page = mine;
  return () => {
    if (page === mine) page = null;
  };
}

/** True when the browser's marks are another user's, or were this page's user's and are gone. */
export function isStalePage(state: AccountState | null = readState()): boolean {
  if (page === null) return false;
  const owner = state?.owner;
  return owner === undefined ? page.claimed : owner !== page.owner;
}

/**
 * Saves the marks and, in a browser that signed in, queues the changes. All or nothing.
 * A page left open after its user signed out or was replaced saves nothing.
 */
export function saveWithOps(marks: Mark[], ops: Omit<MarkOp, "time">[], now: number): boolean {
  // One read: the owner that is checked is the owner that gets the queue.
  const state = readState();
  if (isStalePage(state)) return false;
  if (state === null) return saveMarks(marks, now);
  const queue = [...state.queue];
  for (const { mark, keys } of ops) {
    const last = queue.at(-1)?.time ?? Number.NEGATIVE_INFINITY;
    const op = toOp(mark, keys, Math.max(now, last + 1));
    if (op !== null) queue.push(op);
  }
  if (!writeState({ ...state, queue: queue.slice(-MARKS_MAX) })) return false;
  if (saveMarks(marks, now)) return true;
  writeState(state);
  return false;
}

/** Whose marks this browser holds; undefined when they belong to no account. */
export function marksOwner(): string | undefined {
  return readState()?.owner;
}

/** True when the browser holds changes that did not reach the account. */
export function hasQueuedMarks(): boolean {
  return (readState()?.queue.length ?? 0) > 0;
}

/** Takes the sent changes out, one for one, and keeps those added while waiting. */
function withoutSent(queue: MarkOp[], sent: MarkOp[]): MarkOp[] {
  const left = sent.map((op) => JSON.stringify(op));
  return queue.filter((op) => {
    const index = left.indexOf(JSON.stringify(op));
    if (index === -1) return true;
    left.splice(index, 1);
    return false;
  });
}

function readRows(body: unknown): MarkRow[] | null {
  if (body === null || typeof body !== "object") return null;
  const { marks } = body as Record<string, unknown>;
  if (!Array.isArray(marks)) return null;
  const valid = marks.every(
    (row) => isMark(row) && Number.isFinite((row as Partial<MarkRow>).changed),
  );
  return valid ? (marks as MarkRow[]) : null;
}

/** The state to sync with, or null when the browser refuses to save. */
function prepare(owner: string, saved: Mark[], state: AccountState | null): AccountState | null {
  if (state?.owner === owner) return state;
  const next: AccountState = { owner, queue: [] };
  if (state === null) {
    // First sign-in here: the marks made before it go to the account.
    for (const mark of [...saved].sort((a, b) => a.at - b.at)) {
      const op = toOp(mark, mark.keys, mark.at);
      if (op !== null) next.queue.push(op);
    }
    next.queue = next.queue.slice(-MARKS_MAX);
  } else if (!saveMarks([], Date.now())) {
    return null;
  }
  return writeState(next) ? next : null;
}

async function run(owner: string, send: typeof fetch, takeOver: boolean): Promise<SyncResult> {
  const saved = loadMarks();
  if (saved === null) return "failed";
  const old = readState();
  // Someone signed out or in from another tab: this page has no say over the marks any more.
  if (!takeOver && old?.owner !== owner) return "signed-out";
  const state = prepare(owner, saved, old);
  if (state === null) return "failed";
  if (page?.owner === owner) page.claimed = true;

  let start = 0;
  let rows: MarkRow[];
  let queue: MarkOp[];
  do {
    const ops = state.queue.slice(start, start + OPS_MAX);
    const body = JSON.stringify({ owner, ops });
    const response = await send("/marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      keepalive: new TextEncoder().encode(body).length < KEEPALIVE_BYTES,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body,
    });
    if (response.status === 401) {
      // Nobody is signed in after all: what the browser held before this page stays.
      if (start === 0 && old?.owner !== owner && readState()?.owner === owner) {
        if (old === null) localStorage.removeItem(ACCOUNT_KEY);
        else if (writeState(old)) saveMarks(saved, Date.now());
      }
      return "signed-out";
    }
    if (response.status !== 200) return "failed";
    const answer = readRows(await response.json());
    const current = readState();
    if (answer === null || current?.owner !== owner) return "failed";
    rows = answer;
    queue = withoutSent(current.queue, ops);
    if (!writeState({ owner, queue })) return "failed";
    start += OPS_MAX;
  } while (start < state.queue.length);

  const now = Date.now();
  return saveMarks(toMarks(applyOps(rows, queue, now)), now) ? "synced" : "failed";
}

type Job = { owner: string; result: Promise<SyncResult>; next: Promise<SyncResult> | null };
let running: Job | null = null;

/** One tab at a time: a slow old answer must not replace what another tab has just received. */
async function runAlone(owner: string, send: typeof fetch, takeOver: boolean): Promise<SyncResult> {
  const work = () => run(owner, send, takeOver);
  try {
    // Missing in old browsers and on pages opened without HTTPS.
    return await (navigator.locks?.request(LOCK, work) ?? work());
  } catch {
    return "failed";
  }
}

function start(owner: string, send: typeof fetch, takeOver: boolean): Promise<SyncResult> {
  const result = runAlone(owner, send, takeOver);
  const job: Job = { owner, result, next: null };
  running = job;
  job.result = result.then((value) => {
    if (running === job && job.next === null) running = null;
    return value;
  });
  return job.result;
}

/**
 * Sends the queued changes to the account and puts its marks into this browser. A call
 * during a running one waits for it, then all such calls share one more run.
 * takeOver lets a page that has just loaded claim a browser with nobody's or another
 * user's marks. A page left open must not: its user may have signed out since.
 */
export function syncMarks(
  owner: string,
  send: typeof fetch = fetch,
  takeOver = true,
): Promise<SyncResult> {
  if (running?.owner !== owner) return start(owner, send, takeOver);
  running.next ??= running.result.then(() => start(owner, send, false));
  return running.next;
}

/** Leaves no marks in this browser: after signing out or deleting the account. */
export function forgetMarks(): void {
  for (const key of [MARKS_KEY, ACCOUNT_KEY]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Blocked storage holds no marks.
    }
  }
  clearHiddenCookie();
}
