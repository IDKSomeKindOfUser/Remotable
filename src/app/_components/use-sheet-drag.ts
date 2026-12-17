import { type PointerEvent as ReactPointerEvent, useRef } from "react";
import { closeDialogAnimated } from "./close-animated";

const PHONE_QUERY = "(max-width: 719px)";
const CLOSE_FRACTION = 0.3;
const FLICK_SPEED = 0.5;
const TAP_SLOP = 4;

type Drag = {
  pointerId: number;
  startY: number;
  startedAt: number;
  fromGrab: boolean;
};

function clearDragStyles(dialog: HTMLDialogElement) {
  dialog.style.removeProperty("translate");
  dialog.style.removeProperty("transition");
  dialog.style.removeProperty("--drag");
}

/** Pulls the verdict drawer down as a bottom sheet on phones. */
export function useSheetDrag() {
  const drag = useRef<Drag | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDialogElement>) => {
    if (event.button > 0 || !window.matchMedia?.(PHONE_QUERY).matches) return;
    const target = event.target as Element | null;
    if (target === null) return;
    if (target.closest("button, a, input, textarea, select, [role='button']") !== null) return;
    const zone = target.closest(".drawer-grab, .drawer-cover");
    if (zone === null) return;
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startedAt: performance.now(),
      fromGrab: zone.classList.contains("drawer-grab"),
    };
    try {
      zone.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture is best effort; the dialog still gets moves while the finger is down.
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDialogElement>) => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    const dialog = event.currentTarget;
    const dy = Math.max(0, event.clientY - current.startY);
    dialog.style.setProperty("translate", `0 ${dy}px`);
    dialog.style.setProperty("transition", "none");
    const height = dialog.offsetHeight;
    dialog.style.setProperty("--drag", String(height > 0 ? dy / height : 0));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDialogElement>) => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    drag.current = null;
    const dialog = event.currentTarget;
    const rawDy = event.clientY - current.startY;
    const dy = Math.max(0, rawDy);
    const elapsed = performance.now() - current.startedAt;
    const height = dialog.offsetHeight;
    const fast = elapsed > 0 && dy / elapsed > FLICK_SPEED;
    const far = dy > height * CLOSE_FRACTION;
    const tap = current.fromGrab && Math.abs(rawDy) < TAP_SLOP;
    clearDragStyles(dialog);
    if (far || fast || tap) closeDialogAnimated(dialog);
  };

  const onPointerCancel = (event: ReactPointerEvent<HTMLDialogElement>) => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    drag.current = null;
    clearDragStyles(event.currentTarget);
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
