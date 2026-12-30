"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lang } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { LetterProfile } from "@/letters/template";
import { findMark, type Mark, type MarkKind } from "@/marks/marks";
import { cardKeys, isAwayMark } from "@/marks/use-marks";
import { JobCard } from "./job-card";
import { MarkedCard } from "./marked-card";
import { VerdictDrawer } from "./verdict-drawer";
import { canViewTransition, type ViewTransitionNames, viewTransition } from "./view-transition";

/** A mixed card in a marked tab: a full card or a short saved card. */
export type MarkedEntry = FeedItem | { mark: Mark; gone: boolean };

type Props = {
  items: FeedItem[];
  country: string;
  lang: Lang;
  details?: LetterProfile;
  resume?: string | null;
  loadDescription?: (source: string, externalId: string) => Promise<string | null>;
  improve?: (request: {
    source: string;
    externalId: string;
    skills: string[];
    about: string;
    country: string;
  }) => Promise<string | null>;
  marks?: Mark[];
  onMark?: (item: FeedItem, kind: MarkKind) => unknown;
  onShortMark?: (mark: Mark, kind: MarkKind) => void;
  /** Cards in the order they are shown in a marked tab, full and short together. */
  mixed?: MarkedEntry[];
  emptyText?: string;
  /** Called after every commit, once the cards on the page match the list. */
  onCommit?: () => void;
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
export function JobList({
  items,
  country,
  lang,
  details,
  resume,
  loadDescription,
  improve,
  marks,
  onMark,
  onShortMark,
  mixed,
  emptyText,
  onCommit,
}: Props) {
  const [selected, setSelected] = useState<FeedItem | null>(null);
  const visible = useMemo(() => {
    if (mixed !== undefined || marks === undefined) return items;
    const filtered = items.filter((item) => !isAwayMark(findMark(marks, cardKeys(item))));
    // Nothing filtered: keep the same array identity for the view transition check.
    return filtered.length === items.length ? items : filtered;
  }, [items, marks, mixed]);
  const [shown, setShown] = useState(visible);
  const trigger = useRef<HTMLElement | null>(null);
  const cards = useRef<HTMLDivElement>(null);

  // Without view transitions the new feed shows up on the same render, never a frame late.
  const list = canViewTransition() ? shown : visible;

  useEffect(() => {
    if (visible === shown) return;
    if (!canViewTransition()) {
      setShown(visible);
      return;
    }
    viewTransition({
      kind: "vt-feed",
      before: (names) => nameVisibleCards(names, cards.current, shown),
      update: () => setShown(visible),
      after: (names) => nameVisibleCards(names, cards.current, visible),
    });
  }, [visible, shown]);

  useEffect(() => onCommit?.());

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

  const renderItem = (item: FeedItem) => (
    <JobCard
      key={`${item.job.source}-${item.job.externalId}`}
      item={item}
      country={country}
      lang={lang}
      onOpen={onOpen}
      profile={details}
      mark={marks === undefined ? undefined : findMark(marks, cardKeys(item))}
      onMark={onMark}
    />
  );

  return (
    <>
      <div className="cards" ref={cards}>
        {mixed !== undefined ? (
          mixed.length === 0 && emptyText !== undefined ? (
            // biome-ignore lint/a11y/useSemanticElements: the empty tab sentence is a focusable live region
            <p className="mark-empty" role="status" tabIndex={-1}>
              {emptyText}
            </p>
          ) : (
            mixed.map((entry) =>
              "job" in entry ? (
                renderItem(entry)
              ) : (
                <MarkedCard
                  key={`short-${entry.mark.keys[0] ?? entry.mark.url}`}
                  mark={entry.mark}
                  gone={entry.gone}
                  lang={lang}
                  onMark={onShortMark}
                />
              ),
            )
          )
        ) : (
          list.map(renderItem)
        )}
      </div>
      <VerdictDrawer
        item={selected}
        country={country}
        lang={lang}
        onClose={onClose}
        requestClose={onRequestClose}
        details={details}
        resume={resume}
        loadDescription={loadDescription}
        improve={improve}
        mark={
          selected === null || marks === undefined ? undefined : findMark(marks, cardKeys(selected))
        }
        onMark={onMark}
      />
    </>
  );
}
