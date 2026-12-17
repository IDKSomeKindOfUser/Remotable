"use client";

import { Moon, Sun } from "lucide-react";
import { type Lang, messages } from "@/i18n/messages";
import { THEME_COOKIE, type Theme } from "./theme";
import { Tooltip } from "./tooltip";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

function currentTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Switches light and dark. The choice goes to a cookie the layout reads, so the page loads without a flash. */
export function ThemeToggle({ lang }: { lang: Lang }) {
  const t = messages(lang);

  const toggle = () => {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    const apply = () => {
      document.documentElement.dataset.theme = next;
    };
    // A short crossfade instead of every colour jumping at once; instant without support or with reduced motion.
    if (
      typeof document.startViewTransition === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      document.startViewTransition(apply);
    } else {
      apply();
    }
    // biome-ignore lint/suspicious/noDocumentCookie: one plain cookie, the Cookie Store API is not in Safari.
    document.cookie = `${THEME_COOKIE}=${next}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
  };

  return (
    <Tooltip label={t.theme.toggle} className="theme-tip">
      <button type="button" className="theme-toggle" onClick={toggle} aria-label={t.theme.toggle}>
        <Moon className="theme-moon" size={18} strokeWidth={1.75} aria-hidden />
        <Sun className="theme-sun" size={18} strokeWidth={1.75} aria-hidden />
      </button>
    </Tooltip>
  );
}
