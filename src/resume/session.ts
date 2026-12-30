"use client";

import { useSyncExternalStore } from "react";

/** The visitor's resume text for this tab: memory only, never saved or sent. */
let current = "";
const listeners = new Set<() => void>();

export function sessionResume(): string {
  return current;
}

const drafts = new Map<string, string>();

/** The edited text for this original resume, else the original itself. Memory only. */
export function resumeDraft(original: string): string {
  return drafts.get(original) ?? original;
}

export function setResumeDraft(original: string, text: string): void {
  if (text === original) drafts.delete(original);
  else drafts.set(original, text);
}

export function setSessionResume(text: string): void {
  if (text === "") drafts.clear();
  if (text === current) return;
  current = text;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): string {
  return current;
}

function getServerSnapshot(): string {
  return "";
}

export function useSessionResume(): string {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
