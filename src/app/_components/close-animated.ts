type Animatable = Element & {
  getAnimations?: () => Animation[];
};

const dialogCloses = new WeakMap<HTMLDialogElement, () => void>();

function isInfinite(animation: Animation): boolean {
  const timing = animation.effect?.getComputedTiming?.();
  return timing?.iterations === Number.POSITIVE_INFINITY;
}

/**
 * Plays an exit that has already started (the class or state that triggers it is
 * set) and calls `done` when it ends. `getAnimations` flushes styles, so it sees
 * the transition. With no finite animation `done` runs synchronously.
 * Returns a cancel function that stops `done` from being called.
 */
export function closeAnimated(element: Element, done: () => void): () => void {
  const animations = ((element as Animatable).getAnimations?.() ?? []).filter(
    (animation) => !isInfinite(animation),
  );
  if (animations.length === 0) {
    done();
    return () => {};
  }
  let cancelled = false;
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (cancelled) return;
    done();
  });
  return () => {
    cancelled = true;
  };
}

/**
 * Adds `is-closing` to a dialog, waits for its exit, then closes it and removes
 * the class. Repeated calls while closing do not stack.
 */
export function closeDialogAnimated(dialog: HTMLDialogElement, done?: () => void): void {
  if (dialogCloses.has(dialog)) return;
  dialog.classList.add("is-closing");
  let settled = false;
  const cancel = closeAnimated(dialog, () => {
    settled = true;
    dialogCloses.delete(dialog);
    dialog.close();
    dialog.classList.remove("is-closing");
    done?.();
  });
  if (!settled) dialogCloses.set(dialog, cancel);
}

/** Reopening cancels a pending close and clears its class. */
export function cancelDialogClose(dialog: HTMLDialogElement): void {
  const cancel = dialogCloses.get(dialog);
  if (cancel !== undefined) {
    dialogCloses.delete(dialog);
    cancel();
  }
  dialog.classList.remove("is-closing");
}
