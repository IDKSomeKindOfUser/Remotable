"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { LetterProfile } from "@/letters/template";
import { JobCard } from "./job-card";
import { VerdictDrawer } from "./verdict-drawer";
import { canViewTransition, type ViewTransitionNames, viewTransition } from "./view-transition";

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

function cardTransitionName(item: FeedItem): string {
  return `card-${item.job.source}-${item.job.externalId}`.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function nameVisibleCards(
  names: ViewTransitionNames,
  container: HTMLElement | null,
  items: FeedItem[],
): void {
  if (container === null) return;
  const cards = container.querySelectorAll<HTMLElement>(".job-card");
  cards.forEach((element, index) => {
    const item = items[index];
    if (item === undefined) return;
    const box = element.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom >= 0) {
      names.set(element, cardTransitionName(item));
    }
  });
}

/** The job cards and the "Why this verdict" drawer they open. */
export function JobList({ items, country, lang, details, loadDescription, improve }: Props) {
  const [selected, setSelected] = useState<FeedItem | null>(null);
  const [shown, setShown] = useState(items);
  const trigger = useRef<HTMLElement | null>(null);
  const cards = useRef<HTMLDivElement>(null);

  // Without view transitions the new feed shows up on the same render, never a frame late.
  const list = canViewTransition() ? shown : items;

  useEffect(() => {
    if (items === shown) return;
    if (!canViewTransition()) {
      setShown(items);
      return;
    }
    viewTransition({
      kind: "vt-feed",
      before: (names) => nameVisibleCards(names, cards.current, shown),
      update: () => setShown(items),
      after: (names) => nameVisibleCards(names, cards.current, items),
    });
  }, [items, shown]);

  const onOpen = useCallback((item: FeedItem, element: HTMLElement) => {
    trigger.current = element;
    const card = element.closest<HTMLElement>(".job-card");
    const cover = card?.querySelector<HTMLElement>(".card-cover") ?? null;
    const mark = card?.querySelector<HTMLElement>(".card-mark") ?? null;
    viewTransition({
      kind: "vt-morph",
      before: (names) => {
        names.set(card, "box");
        names.set(cover, "cover");
        names.set(mark, "mark");
      },
      update: () => setSelected(item),
      after: (names) => {
        const dialog = document.querySelector<HTMLDialogElement>("dialog.drawer");
        if (dialog === null) return;
        names.set(dialog, "box");
        names.set(dialog.querySelector<HTMLElement>(".drawer-cover"), "cover");
        names.set(dialog.querySelector<HTMLElement>(".drawer-mark"), "mark");
      },
    });
  }, []);

  const onClose = useCallback(() => {
    setSelected(null);
    trigger.current?.focus();
    trigger.current = null;
  }, []);

  const onRequestClose = useCallback((dialog: HTMLDialogElement) => {
    const button = trigger.current;
    const card = button?.closest<HTMLElement>(".job-card") ?? null;
    const cover = card?.querySelector<HTMLElement>(".card-cover") ?? null;
    const mark = card?.querySelector<HTMLElement>(".card-mark") ?? null;
    viewTransition({
      kind: "vt-morph",
      before: (names) => {
        names.set(dialog, "box");
        names.set(dialog.querySelector<HTMLElement>(".drawer-cover"), "cover");
        names.set(dialog.querySelector<HTMLElement>(".drawer-mark"), "mark");
      },
      update: () => dialog.close(),
      after: (names) => {
        names.set(card, "box");
        names.set(cover, "cover");
        names.set(mark, "mark");
      },
    });
  }, []);

  return (
    <>
      <div className="cards" ref={cards}>
        {list.map((item) => (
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
        requestClose={onRequestClose}
        details={details}
        loadDescription={loadDescription}
        improve={improve}
      />
    </>
  );
}
