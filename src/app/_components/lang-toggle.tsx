"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LANG_COOKIE, type Lang, messages } from "@/i18n/messages";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Switches English and Russian. The choice goes to a cookie the layout reads, then the page reloads. */
export function LangToggle({ lang }: { lang: Lang }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next: Lang = lang === "en" ? "ru" : "en";
  const t = messages(lang);

  const toggle = () => {
    // biome-ignore lint/suspicious/noDocumentCookie: one plain cookie, the Cookie Store API is not in Safari.
    document.cookie = `${LANG_COOKIE}=${next}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
    // The button dims until the page arrives in the new language.
    startTransition(() => router.refresh());
  };

  return (
    <button
      type="button"
      className="lang-toggle"
      onClick={toggle}
      aria-label={t.lang.label}
      aria-busy={pending || undefined}
    >
      {next.toUpperCase()}
    </button>
  );
}
