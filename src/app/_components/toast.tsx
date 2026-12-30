"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { closeAnimated } from "./close-animated";

export const TOAST_MS = 3000;
/** How long a toast with an action stays, so there is time to undo. */
export const TOAST_ACTION_MS = 8000;

export type ToastAction = { label: string; run: () => void };
export type ToastOptions = { action?: ToastAction; error?: boolean };
export type ToastMessage = {
  id: number;
  text: string;
  action?: ToastAction;
  error?: boolean;
} | null;

type PopoverElement = HTMLElement & {
  showPopover?: () => void;
  hidePopover?: () => void;
};

type ShowToast = (text: string, options?: ToastOptions) => void;

const listeners: ShowToast[] = [];

/** Goes to the newest host only: a modal dialog makes the page toast unclickable. */
export function showToast(text: string, options?: ToastOptions): void {
  listeners.at(-1)?.(text, options);
}

export function Toast({ message }: { message: ToastMessage }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [messageId, setMessageId] = useState(0);
  const [action, setAction] = useState<ToastAction | undefined>(undefined);
  const [error, setError] = useState(false);
  const shown = useRef(false);
  const cancelExit = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const element = ref.current as PopoverElement | null;
    if (message === null) {
      setOpen(false);
      return;
    }
    setText(message.text);
    setMessageId(message.id);
    setAction(message.action);
    setError(message.error === true);
    setOpen(true);
    try {
      element?.showPopover?.();
    } catch {
      // The popover API may be missing or the element already open.
    }
    timer.current = setTimeout(
      () => {
        timer.current = null;
        setOpen(false);
      },
      message.action === undefined ? TOAST_MS : TOAST_ACTION_MS,
    );
    return () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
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

  const runAction = () => {
    if (action === undefined) return;
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const run = action.run;
    setOpen(false);
    run();
  };

  const marked = action !== undefined || error;
  const role = error ? "alert" : "status";

  return (
    <div
      ref={ref}
      role={role}
      popover="manual"
      className={`toast t-toast${marked ? " mark-toast" : ""}${open ? " is-open" : ""}`}
    >
      {text !== "" && !error && (
        <svg className="toast-check" aria-hidden="true" viewBox="0 0 10.1668 10.1668">
          <path pathLength={1} d="M1 5.52L3.92 9.17L9.17 1" />
        </svg>
      )}
      {/* A new node each time: the same words twice in a row must be announced twice. */}
      {text !== "" && <span key={messageId}>{text}</span>}
      {action !== undefined && (
        <button type="button" onClick={runAction}>
          {action.label}
        </button>
      )}
    </div>
  );
}

/** A toast owned by this component; while mounted it also receives showToast. */
export function useToast(): [ToastMessage, ShowToast, () => void] {
  const [message, setMessage] = useState<ToastMessage>(null);

  const show = useCallback<ShowToast>((text, options) => {
    setMessage((current) => ({
      id: (current?.id ?? 0) + 1,
      text,
      ...(options?.action === undefined ? {} : { action: options.action }),
      ...(options?.error === true ? { error: true } : {}),
    }));
  }, []);

  useEffect(() => {
    listeners.push(show);
    return () => {
      listeners.splice(listeners.indexOf(show), 1);
    };
  }, [show]);

  const clear = useCallback(() => setMessage(null), []);

  return [message, show, clear];
}

export function Toaster() {
  const [message] = useToast();
  return <Toast message={message} />;
}
