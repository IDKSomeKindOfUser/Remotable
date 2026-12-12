"use client";

import { useCallback, useRef, useState } from "react";
import type { Lang } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import { JobCard } from "./job-card";
import { VerdictDrawer } from "./verdict-drawer";

type Props = { items: FeedItem[]; country: string; lang: Lang };

/** The job cards and the "Why this verdict" drawer they open. */
export function JobList({ items, country, lang }: Props) {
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
      <VerdictDrawer item={selected} country={country} lang={lang} onClose={onClose} />
    </>
  );
}
