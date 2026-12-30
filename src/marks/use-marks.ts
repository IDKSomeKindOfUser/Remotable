"use client";

import { useSyncExternalStore } from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import { loadMarks, MARKS_KEY, saveMarks } from "./browser";
import {
  activeMarks,
  findMark,
  type Mark,
  type MarkKind,
  markKey,
  withMark,
  withoutMark,
} from "./marks";

/** How long a postponed job stays out of the feed, matching activeMarks. */
export const LATER_MS = 7 * 86_400_000;

export type MarkResult = { ok: true; previous: Mark | undefined } | { ok: false };
export type SetMarkResult = { ok: true; previous: Mark | undefined; mark: Mark } | { ok: false };
export type RestoreResult = { ok: true } | { ok: false };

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
  for (const mark of snapshot) {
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

/** Sets a mark on a card, replacing any mark it had. Starts from the freshly read saved list. */
export function setMark(card: FeedItem | Mark, kind: MarkKind): SetMarkResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const keys = cardKeys(card);
  const previous = findMark(saved, keys);
  const at = Date.now();
  const base: Mark = { kind, at, keys, ...markFields(card) };
  const next = withMark(saved, base);
  if (!saveMarks(next, at)) return { ok: false };
  publish();
  return { ok: true, previous, mark: next[0] ?? base };
}

/** Removes the mark of a card, if there is one. Starts from the freshly read saved list. */
export function removeMark(card: FeedItem | Mark): MarkResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const keys = cardKeys(card);
  const previous = findMark(saved, keys);
  const allKeys = previous === undefined ? keys : [...new Set([...keys, ...previous.keys])];
  const next = withoutMark(saved, allKeys);
  const now = Date.now();
  if (!saveMarks(next, now)) return { ok: false };
  publish();
  return { ok: true, previous };
}

/** Brings back the mark a card had before the last change, or removes its mark when it had none. */
export function restoreMark(previous: Mark | undefined, keys: string[]): RestoreResult {
  const saved = loadMarks();
  if (saved === null) return { ok: false };
  const drop = new Set(keys);
  if (previous !== undefined) {
    for (const key of previous.keys) drop.add(key);
  }
  const rest = saved.filter((mark) => !mark.keys.some((key) => drop.has(key)));
  let next = rest;
  if (previous !== undefined) {
    const index = rest.findIndex((mark) => mark.at < previous.at);
    next =
      index === -1
        ? [...rest, previous]
        : [...rest.slice(0, index), previous, ...rest.slice(index)];
  }
  const now = Date.now();
  if (!saveMarks(next, now)) return { ok: false };
  publish();
  return { ok: true };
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
