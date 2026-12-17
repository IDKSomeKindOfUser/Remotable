"use client";

import Form from "next/form";
import { type ReactNode, useEffect, useRef, useTransition } from "react";

/** The feed's GET form: a filter applies as soon as it changes, without a page reload. */
export function FeedForm({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    const form = ref.current;
    if (form === null) return;
    // The native change event: text and number fields fire it on commit, not on every letter.
    // The submit event runs synchronously, so the router navigation joins this transition
    // and the form stays busy until the new results arrive.
    const apply = () => startTransition(() => form.requestSubmit());
    form.addEventListener("change", apply);
    return () => form.removeEventListener("change", apply);
  }, []);

  // Replacing the history entry keeps Back from showing fields that disagree with the URL.
  return (
    <Form
      ref={ref}
      className="page-form"
      action="/"
      replace
      scroll={false}
      aria-busy={busy || undefined}
    >
      {children}
    </Form>
  );
}
