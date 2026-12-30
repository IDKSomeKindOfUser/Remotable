"use client";

import { useSyncExternalStore } from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import { loadMarks, MARKS_KEY, saveMarks } from "./browser";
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

/** One saved change: the marks it took away and the mark it put in their place. */
export type MarkChange = { before: Mark[]; after?: Mark };
export type MarkResult = { ok: true; change: MarkChange } | { ok: false };

const EMPTY: Mark[] = [];
let snapshot: Mark[] = EMPTY;
const listeners = new Set<() => void>();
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
  if ("job" in card) {
    return { title: card.job.title, company: card.job.company, url: card.job.url };
  }
  return { title: card.title, company: card.company, url: card.url };
}

/** Sets a mark on a card, replacing any marks it had. Starts from the freshly read saved list. */
export function setMark(card: FeedItem | Mark, kind: MarkKind): MarkResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const keys = cardKeys(card);
  const at = Date.now();
  const next = withMark(saved, { kind, at, keys, ...markFields(card) });
  if (!saveMarks(next, at)) return { ok: false };
  publish();
  return {
    ok: true,
    change: { before: saved.filter((mark) => sharesKey(mark, keys)), after: next[0] },
  };
}

/** Removes the marks of a card. Starts from the freshly read saved list. */
export function removeMark(card: FeedItem | Mark): MarkResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const keys = cardKeys(card);
  if (!saveMarks(withoutMark(saved, keys), Date.now())) return { ok: false };
  publish();
  return { ok: true, change: { before: saved.filter((mark) => sharesKey(mark, keys)) } };
}

/**
 * Puts back the marks a change took away. When the card was marked again since, for
 * example in another tab, the newer mark stays. False only when the browser refused to save.
 */
export function undoMark({ before, after }: MarkChange): boolean {
  const saved = loadMarks();
  if (saved === null) return false;
  const keys = [...before, ...(after === undefined ? [] : [after])].flatMap((mark) => mark.keys);
  const current = saved.filter((mark) => sharesKey(mark, keys));
  if (!sameMarks(current, after === undefined ? [] : [after])) return true;
  const next = [...withoutMark(saved, keys), ...before].sort((a, b) => b.at - a.at);
  if (!saveMarks(next, Date.now())) return false;
  publish();
  return true;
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
