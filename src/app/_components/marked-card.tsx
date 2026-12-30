"use client";

import { type Lang, messages } from "@/i18n/messages";
import type { Mark, MarkKind } from "@/marks/marks";
import { formatMarkDate, markStatusText } from "@/marks/use-marks";
import { MarkActions } from "./job-card";

type Props = {
  mark: Mark;
  gone?: boolean;
  lang: Lang;
  onMark?: (mark: Mark, kind: MarkKind) => void;
};

/** The short card for a saved mark without a full card: company, title link, date and mark buttons. */
export function MarkedCard({ mark, gone = false, lang, onMark }: Props) {
  const t = messages(lang).marks;
  const status = markStatusText(mark, lang);
  return (
    <article className="job-card mark-card">
      <div className="card-body">
        <p className="mark-card-company">{mark.company}</p>
        <h2 className="job-title">
          <a href={mark.url} target="_blank" rel="noopener noreferrer">
            {mark.title}
          </a>
        </h2>
        {gone && <p className="mark-gone">{t.gone}</p>}
        <p className="mark-date">
          {status !== null ? (
            <span className="mark-status">{status}</span>
          ) : (
            formatMarkDate(mark.at, lang)
          )}
        </p>
        <MarkActions
          title={mark.title}
          lang={lang}
          mark={mark}
          onMark={(kind) => onMark?.(mark, kind)}
        />
      </div>
    </article>
  );
}
