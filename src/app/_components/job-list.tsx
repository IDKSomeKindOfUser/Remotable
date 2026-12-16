"use client";

import { useCallback, useRef, useState } from "react";
import type { Lang } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { LetterProfile } from "@/letters/template";
import { JobCard } from "./job-card";
import { VerdictDrawer } from "./verdict-drawer";

type Props = {
  items: FeedItem[];
  country: string;
  lang: Lang;
  details?: LetterProfile;
  loadDescription?: (source: string, externalId: string) => Promise<string | null>;
  improve?: (request: {
    source: string;
    externalId: string;
    skills: string[];
    about: string;
    country: string;
  }) => Promise<string | null>;
};

/** The job cards and the "Why this verdict" drawer they open. */
export function JobList({ items, country, lang, details, loadDescription, improve }: Props) {
  const [selected, setSelected] = useState<FeedItem | null>(null);
  const trigger = useRef<HTMLElement | null>(null);

  const onOpen = useCallback((item: FeedItem, element: HTMLElement) => {
    trigger.current = element;
    setSelected(item);
  }, []);

  const onClose = useCallback(() => {
    setSelected(null);
    trigger.current?.focus();
    trigger.current = null;
  }, []);

  return (
    <>
      <div className="cards">
        {items.map((item) => (
          <JobCard
            key={`${item.job.source}-${item.job.externalId}`}
            item={item}
            country={country}
            lang={lang}
            onOpen={onOpen}
          />
        ))}
      </div>
      <VerdictDrawer
        item={selected}
        country={country}
        lang={lang}
        onClose={onClose}
        details={details}
        loadDescription={loadDescription}
        improve={improve}
      />
    </>
  );
}
