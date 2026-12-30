"use client";

import { useSyncExternalStore } from "react";

/** The visitor's resume text for this tab: memory only, never saved or sent. */
let current = "";
const listeners = new Set<() => void>();

export function sessionResume(): string {
  return current;
}

export function setSessionResume(text: string): void {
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
