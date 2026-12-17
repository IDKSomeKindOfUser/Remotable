import { flushSync } from "react-dom";

export type ViewTransitionKind = "vt-morph" | "vt-feed";

export type ViewTransitionNames = {
  set: (element: HTMLElement | null, name: string) => void;
  clear: (element: HTMLElement | null) => void;
  clearAll: () => void;
};

type Options = {
  kind: ViewTransitionKind;
  before?: (names: ViewTransitionNames) => void;
  update: () => void;
  after?: (names: ViewTransitionNames) => void;
};

let nextId = 0;
const owners = new WeakMap<HTMLElement, number>();
const active = new Map<ViewTransitionKind, Set<number>>();

/** True when the browser has the View Transitions API and motion is not reduced. */
export function canViewTransition(): boolean {
  if (typeof document === "undefined" || typeof document.startViewTransition !== "function") {
    return false;
  }
  const reduced =
    typeof window === "undefined"
      ? false
      : (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  return !reduced;
}

function createNames(id: number): ViewTransitionNames {
  const owned = new Set<HTMLElement>();

  const clear = (element: HTMLElement | null) => {
    if (element === null || owners.get(element) !== id) return;
    element.style.removeProperty("view-transition-name");
    owners.delete(element);
    owned.delete(element);
  };

  return {
    set(element, name) {
      if (element === null) return;
      element.style.setProperty("view-transition-name", name);
      owners.set(element, id);
      owned.add(element);
    },
    clear,
    clearAll() {
      for (const element of [...owned]) clear(element);
    },
  };
}

/**
 * Runs `update` as a view transition of the given kind, or directly when transitions are unavailable.
 * Names set through the callbacks are removed when the transition settles; a newer transition keeps its own.
 */
export function viewTransition({ kind, before, update, after }: Options): void {
  if (!canViewTransition()) {
    update();
    return;
  }

  const id = ++nextId;
  const names = createNames(id);
  const root = document.documentElement;
  let ids = active.get(kind);
  if (ids === undefined) {
    ids = new Set();
    active.set(kind, ids);
  }
  ids.add(id);
  root.classList.add(kind);
  before?.(names);

  const transition = document.startViewTransition(() => {
    names.clearAll();
    flushSync(update);
    after?.(names);
  });

  const done = () => {
    names.clearAll();
    const current = active.get(kind);
    current?.delete(id);
    if (current !== undefined && current.size === 0) {
      active.delete(kind);
      root.classList.remove(kind);
    }
  };
  transition.finished.then(done, done);
}
