"use client";

import { useEffect, useSyncExternalStore } from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import { isStalePage, marksOwner, saveWithOps, syncMarks, watchPage } from "./account";
import { loadMarks, MARKS_KEY, readCookie } from "./browser";
import {
  activeMarks,
  LATER_MS,
  type Mark,
  type MarkKind,
  markKey,
  sharesKey,
  withMark,
  withoutMark,
} from "./marks";
import { TEXT_LENGTH } from "./merge";

/** One saved change: the marks it took away and the mark it put in their place. */
export type MarkChange = { before: Mark[]; after?: Mark; owner?: string };
export type MarkResult = { ok: true; change: MarkChange } | { ok: false };

const EMPTY: Mark[] = [];
let snapshot: Mark[] = EMPTY;
const listeners = new Set<() => void>();
/** Called after a change made on this page, not after a sync or a change in another tab. */
const changeListeners = new Set<() => void>();
let bound = false;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;

function sameMark(a: Mark, b: Mark): boolean {
  return (
    a.kind === b.kind &&
    a.at === b.at &&
    a.title === b.title &&
    a.company === b.company &&
    a.url === b.url &&
    a.keys.length === b.keys.length &&
    a.keys.every((key, index) => key === b.keys[index])
  );
}

function sameMarks(a: Mark[], b: Mark[]): boolean {
  return (
    a.length === b.length &&
    a.every((mark, index) => {
      const other = b[index];
      return other !== undefined && sameMark(mark, other);
    })
  );
}

function getSnapshot(): Mark[] {
  const next = activeMarks(loadMarks() ?? [], Date.now());
  if (!sameMarks(snapshot, next)) snapshot = next;
  return snapshot;
}

function getServerSnapshot(): Mark[] {
  return EMPTY;
}

function scheduleExpiry(): void {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
  if (listeners.size === 0) return;
  let next = Number.POSITIVE_INFINITY;
  for (const mark of getSnapshot()) {
    if (mark.kind === "later") next = Math.min(next, mark.at + LATER_MS);
  }
  if (!Number.isFinite(next)) return;
  expiryTimer = setTimeout(
    () => {
      expiryTimer = null;
      publish();
    },
    Math.max(0, next - Date.now()),
  );
}

function publish(): void {
  const next = activeMarks(loadMarks() ?? [], Date.now());
  if (!sameMarks(snapshot, next)) snapshot = next;
  for (const listener of listeners) listener();
  scheduleExpiry();
}

function publishChange(): void {
  publish();
  for (const listener of changeListeners) listener();
}

/** A save refused on a page left behind: the sync finds it signed out and reloads it. */
function reloadIfStale(): void {
  if (isStalePage()) for (const listener of changeListeners) listener();
}

/** Saves a change made on this page; false when nothing was saved. */
function save(marks: Mark[], ops: Parameters<typeof saveWithOps>[1], now: number): boolean {
  if (!saveWithOps(marks, ops, now)) {
    reloadIfStale();
    return false;
  }
  publishChange();
  return true;
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== MARKS_KEY) return;
  publish();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!bound && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
    bound = true;
  }
  scheduleExpiry();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (bound && typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
        bound = false;
      }
      if (expiryTimer !== null) {
        clearTimeout(expiryTimer);
        expiryTimer = null;
      }
    }
  };
}

/** The active marks of this browser, kept in sync with storage events and saves. */
export function useMarks(): Mark[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Keeps the marks of a signed-in user in step with the account: on load, after every
 * change and on return to the page. refresh runs when the sync changed the hidden jobs
 * or the page still shows a user who has signed out.
 */
export function useAccountSync(owner: string | null, refresh: () => void): void {
  useEffect(() => {
    if (owner === null) return;
    const release = watchPage(owner);
    const run = async (takeOver: boolean) => {
      const hidden = readCookie();
      const result = await syncMarks(owner, fetch, takeOver);
      publish();
      if (result === "signed-out" || readCookie() !== hidden) refresh();
    };
    const sync = () => void run(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    void run(true);
    changeListeners.add(sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      release();
      changeListeners.delete(sync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [owner, refresh]);
}

/** True for marks that keep a card out of the feed. */
export function isAwayKind(kind: MarkKind | undefined): boolean {
  return kind === "later" || kind === "hidden";
}

export function isAwayMark(mark: Mark | undefined): boolean {
  return mark !== undefined && isAwayKind(mark.kind);
}

/** The keys of a card: the main row first, then every other row; a saved mark keeps its own keys. */
export function cardKeys(card: FeedItem | Mark): string[] {
  if ("job" in card) {
    const keys = [markKey(card.job.source, card.job.externalId)];
    for (const variant of card.variants ?? []) {
      keys.push(markKey(variant.job.source, variant.job.externalId));
    }
    return [...new Set(keys)];
  }
  return card.keys;
}

function markFields(card: FeedItem | Mark): { title: string; company: string; url: string } {
  const { title, company, url } = "job" in card ? card.job : card;
  // The account takes no longer texts.
  return { title: title.slice(0, TEXT_LENGTH), company: company.slice(0, TEXT_LENGTH), url };
}

/** Sets a mark on a card, replacing any marks it had. Starts from the freshly read saved list. */
export function setMark(card: FeedItem | Mark, kind: MarkKind): MarkResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const keys = cardKeys(card);
  const at = Date.now();
  const next = withMark(saved, { kind, at, keys, ...markFields(card) });
  const after = next[0];
  const ops = after === undefined ? [] : [{ keys: after.keys, mark: after }];
  if (!save(next, ops, at)) return { ok: false };
  return {
    ok: true,
    change: { before: saved.filter((mark) => sharesKey(mark, keys)), after, owner: marksOwner() },
  };
}

/** Removes the marks of a card. Starts from the freshly read saved list. */
export function removeMark(card: FeedItem | Mark): MarkResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const keys = cardKeys(card);
  const before = saved.filter((mark) => sharesKey(mark, keys));
  const gone = [...new Set([...keys, ...before.flatMap((mark) => mark.keys)])];
  const ops = [{ keys: gone, mark: null }];
  if (!save(withoutMark(saved, keys), ops, Date.now())) return { ok: false };
  return { ok: true, change: { before, owner: marksOwner() } };
}

/** The mark as this page set it. The account may have joined more rows and moved a fast clock back. */
function isOwnChange(current: Mark[], after: Mark): boolean {
  const [mark, ...others] = current;
  return (
    mark !== undefined &&
    others.length === 0 &&
    mark.kind === after.kind &&
    mark.at <= after.at &&
    after.keys.every((key) => mark.keys.includes(key))
  );
}

/**
 * Puts back the marks a change took away. When the card was marked again since, for
 * example in another tab, the newer mark stays. False only when the browser refused to save.
 */
export function undoMark({ before, after, owner }: MarkChange): boolean {
  const saved = loadMarks();
  if (saved === null) return false;
  // A change made just before the first sign-in went to the account with the other marks.
  if (owner !== undefined && marksOwner() !== owner) return true;
  const keys = [...before, ...(after === undefined ? [] : [after])].flatMap((mark) => mark.keys);
  const current = saved.filter((mark) => sharesKey(mark, keys));
  if (after === undefined ? current.length > 0 : !isOwnChange(current, after)) return true;
  const next = [...withoutMark(saved, keys), ...before].sort((a, b) => b.at - a.at);
  const ops = [
    ...current.map((mark) => ({ keys: mark.keys, mark: null })),
    ...before.map((mark) => ({ keys: mark.keys, mark })),
  ];
  return save(next, ops, Date.now());
}

/** "December 28" in English, "28 декабря" in Russian. */
export function formatMarkDate(at: number, lang: Lang): string {
  return new Date(at).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-US", {
    day: "numeric",
    month: "long",
  });
}

/** "Applied December 28" or "Back on January 6"; nothing for a hidden job. */
export function markStatusText(mark: Mark, lang: Lang): string | null {
  const t = messages(lang).marks;
  if (mark.kind === "applied") return t.appliedOn(formatMarkDate(mark.at, lang));
  if (mark.kind === "later") return t.backOn(formatMarkDate(mark.at + LATER_MS, lang));
  return null;
}
