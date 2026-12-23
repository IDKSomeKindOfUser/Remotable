"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { LANG_COOKIE, type Lang, messages } from "@/i18n/messages";
import { Tooltip } from "./tooltip";

const YEAR_SECONDS = 60 * 60 * 24 * 365;
const SWAP_IN_MS = 300;
const SWAP_OUT_TIMEOUT_MS = 4000;

/** Switches English and Russian. The choice goes to a cookie the layout reads, then the page reloads. */
export function LangToggle({ lang }: { lang: Lang }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousLang = useRef(lang);
  const next: Lang = lang === "en" ? "ru" : "en";
  const t = messages(lang);

  useEffect(() => {
    if (previousLang.current === lang) return;
    previousLang.current = lang;
    if (swapTimer.current !== null) clearTimeout(swapTimer.current);
    document.documentElement.dataset.langSwap = "in";
    swapTimer.current = setTimeout(() => {
      swapTimer.current = null;
      delete document.documentElement.dataset.langSwap;
    }, SWAP_IN_MS);
  }, [lang]);

  useEffect(() => {
    return () => {
      if (swapTimer.current !== null) clearTimeout(swapTimer.current);
      delete document.documentElement.dataset.langSwap;
    };
  }, []);

  const toggle = () => {
    if (swapTimer.current !== null) clearTimeout(swapTimer.current);
    document.documentElement.dataset.langSwap = "out";
    swapTimer.current = setTimeout(() => {
      swapTimer.current = null;
      delete document.documentElement.dataset.langSwap;
    }, SWAP_OUT_TIMEOUT_MS);
    // biome-ignore lint/suspicious/noDocumentCookie: one plain cookie, the Cookie Store API is not in Safari.
    document.cookie = `${LANG_COOKIE}=${next}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
    // The button dims until the page arrives in the new language.
    startTransition(() => router.refresh());
  };

  return (
    <Tooltip label={t.lang.label} className="lang-tip">
      <button
        type="button"
        className="lang-toggle"
        onClick={toggle}
        aria-label={`${t.lang.label}: ${next.toUpperCase()}`}
        aria-busy={pending || undefined}
      >
        {next.toUpperCase()}
      </button>
    </Tooltip>
  );
}
