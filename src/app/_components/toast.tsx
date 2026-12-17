"use client";

import { useEffect, useRef, useState } from "react";
import { closeAnimated } from "./close-animated";

export const TOAST_MS = 3000;

export type ToastMessage = { id: number; text: string } | null;

type PopoverElement = HTMLElement & {
  showPopover?: () => void;
  hidePopover?: () => void;
};

const listeners = new Set<(text: string) => void>();

export function showToast(text: string): void {
  for (const listener of listeners) listener(text);
}

export function Toast({ message }: { message: ToastMessage }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const shown = useRef(false);
  const cancelExit = useRef<(() => void) | null>(null);

  useEffect(() => {
    const element = ref.current as PopoverElement | null;
    if (message === null) {
      setOpen(false);
      return;
    }
    setText(message.text);
    setOpen(true);
    try {
      element?.showPopover?.();
    } catch {
      // The popover API may be missing or the element already open.
    }
    const timer = setTimeout(() => {
      setOpen(false);
    }, TOAST_MS);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const element = ref.current as PopoverElement | null;
    if (element === null) return;
    if (open) {
      // A new message cancels a pending exit.
      cancelExit.current?.();
      cancelExit.current = null;
      shown.current = true;
      return;
    }
    if (!shown.current) return;
    shown.current = false;
    const cancel = closeAnimated(element, () => {
      cancelExit.current = null;
      try {
        element.hidePopover?.();
      } catch {
        // The popover API may be missing or the element already hidden.
      }
    });
    cancelExit.current = cancel;
    return () => {
      cancel();
      if (cancelExit.current === cancel) cancelExit.current = null;
    };
  }, [open]);

  return (
    // biome-ignore lint/a11y/useSemanticElements: the popover toast is a div live region by contract.
    <div
      ref={ref}
      role="status"
      popover="manual"
      className={`toast t-toast${open ? " is-open" : ""}`}
    >
      {text !== "" && (
        <svg className="toast-check" aria-hidden="true" viewBox="0 0 10.1668 10.1668">
          <path pathLength={1} d="M1 5.52L3.92 9.17L9.17 1" />
        </svg>
      )}
      {text}
    </div>
  );
}

export function Toaster() {
  const [message, setMessage] = useState<ToastMessage>(null);

  useEffect(() => {
    const listener = (text: string) => {
      setMessage((current) => ({ id: (current?.id ?? 0) + 1, text }));
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return <Toast message={message} />;
}
