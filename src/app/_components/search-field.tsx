"use client";

import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { type Lang, messages } from "@/i18n/messages";

type Props = {
  lang: Lang;
  defaultValue: string;
};

/** The feed search box, with a clear button that dissolves the removed text. */
export function SearchField({ lang, defaultValue }: Props) {
  const t = messages(lang);
  const inputRef = useRef<HTMLInputElement>(null);
  const [hasText, setHasText] = useState(defaultValue.length > 0);
  const [ghost, setGhost] = useState<string | null>(null);

  const clear = () => {
    const input = inputRef.current;
    if (input === null) return;
    const text = input.value;
    if (text !== "") setGhost(text);
    input.value = "";
    setHasText(false);
    input.focus();
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  return (
    <div className="search-field">
      <Search className="search-icon" size={18} strokeWidth={1.75} aria-hidden />
      <label className="visually-hidden" htmlFor="q">
        {t.page.searchLabel}
      </label>
      <div className="search-input">
        <input
          ref={inputRef}
          id="q"
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={t.page.searchPlaceholder}
          onInput={(event) => setHasText(event.currentTarget.value.length > 0)}
        />
        {ghost !== null && (
          <span className="search-ghost" aria-hidden="true" onAnimationEnd={() => setGhost(null)}>
            {ghost}
          </span>
        )}
      </div>
      {hasText && (
        <button
          type="button"
          className="search-clear"
          aria-label={t.page.clearSearch}
          onClick={clear}
        >
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
      )}
      <button className="visually-hidden" type="submit" tabIndex={-1}>
        {t.page.searchButton}
      </button>
    </div>
  );
}
