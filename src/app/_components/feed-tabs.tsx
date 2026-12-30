"use client";

import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { LetterProfile } from "@/letters/template";
import { MARKS_KEY, syncHiddenCookie } from "@/marks/browser";
import { findMark, LATER_MS, type Mark, type MarkKind } from "@/marks/marks";
import {
  cardKeys,
  formatMarkDate,
  isAwayKind,
  isAwayMark,
  type MarkChange,
  removeMark,
  setMark,
  undoMark,
  useAccountSync,
  useMarks,
} from "@/marks/use-marks";
import { JobList, type MarkedEntry } from "./job-list";
import { showToast } from "./toast";

export type MarkedJobsLoader = (
  groups: string[][],
  country: string,
  skills: string[],
) => Promise<(FeedItem | null)[] | null>;

type ImproveFn = (request: {
  source: string;
  externalId: string;
  skills: string[];
  about: string;
  country: string;
}) => Promise<string | null>;

type Props = {
  /** The signed-in user, whose account keeps the marks. */
  owner?: string | null;
  items: FeedItem[];
  count: number;
  country: string;
  lang: Lang;
  skills: string[];
  feedKey: string;
  markedJobsAction: MarkedJobsLoader;
  resultsCount: ReactNode;
  sort: ReactNode;
  pager?: ReactNode;
  empty?: ReactNode;
  details?: LetterProfile;
  resume?: string | null;
  loadDescription?: (source: string, externalId: string) => Promise<string | null>;
  improve?: ImproveFn;
};

type View = "all" | MarkKind;

const TABS: View[] = ["all", "later", "applied", "hidden"];
const NO_ITEMS: FeedItem[] = [];
const PAGE_SIZE = 24;

type PendingFocus = { kind: MarkKind; card: HTMLElement; grid: HTMLElement; index: number };

/** The most rows of one card the server takes: a bigger card must not fail the whole page. */
const ROWS_MAX = 200;

/** All rows, not just the first: a card whose rows changed has to be loaded again. */
function markId(mark: Mark): string {
  return JSON.stringify(mark.keys);
}

type MarkedListProps = {
  view: MarkKind;
  marks: Mark[];
  country: string;
  lang: Lang;
  skills: string[];
  markedJobsAction: MarkedJobsLoader;
  details?: LetterProfile;
  resume?: string | null;
  loadDescription?: (source: string, externalId: string) => Promise<string | null>;
  improve?: ImproveFn;
  onMark: (item: FeedItem, kind: MarkKind) => unknown;
  onShortMark: (mark: Mark, kind: MarkKind) => void;
  onCommit: () => void;
};

function MarkedList({
  view,
  marks,
  country,
  lang,
  skills,
  markedJobsAction,
  details,
  resume,
  loadDescription,
  improve,
  onMark,
  onShortMark,
  onCommit,
}: MarkedListProps) {
  const t = messages(lang).marks;
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [loaded, setLoaded] = useState(() => new Map<string, FeedItem | null>());
  const [failed, setFailed] = useState(false);
  const requested = useRef(new Set<string>());
  const alive = useRef(true);

  const visibleMarks = useMemo(
    () => marks.filter((mark) => mark.kind === view).sort((a, b) => b.at - a.at),
    [marks, view],
  );
  const shownMarks = useMemo(() => visibleMarks.slice(0, limit), [visibleMarks, limit]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const missing = shownMarks.filter((mark) => !requested.current.has(markId(mark)));
    if (missing.length === 0) return;
    for (const mark of missing) requested.current.add(markId(mark));
    for (let start = 0; start < missing.length; start += PAGE_SIZE) {
      const chunk = missing.slice(start, start + PAGE_SIZE);
      void (async () => {
        let result: (FeedItem | null)[] | null;
        try {
          result = await markedJobsAction(
            chunk.map((mark) => mark.keys.slice(0, ROWS_MAX)),
            country,
            skills,
          );
        } catch {
          result = null;
        }
        if (!alive.current) return;
        if (result === null || result.length !== chunk.length) {
          setFailed(true);
          return;
        }
        setLoaded((current) => {
          const next = new Map(current);
          for (const [index, mark] of chunk.entries()) {
            next.set(markId(mark), result[index] ?? null);
          }
          return next;
        });
      })();
    }
  }, [shownMarks, country, skills, markedJobsAction]);

  const entries = shownMarks.map((mark): MarkedEntry => {
    const id = markId(mark);
    if (!loaded.has(id)) return { mark, gone: false };
    const item = loaded.get(id);
    return item === null || item === undefined ? { mark, gone: true } : item;
  });

  const emptyText =
    view === "later" ? t.emptyLater : view === "applied" ? t.emptyApplied : t.emptyHidden;

  return (
    <>
      {failed && (
        <p className="mark-error" role="alert">
          {t.loadFailed}
        </p>
      )}
      <JobList
        items={NO_ITEMS}
        mixed={entries}
        emptyText={emptyText}
        country={country}
        lang={lang}
        details={details}
        resume={resume}
        loadDescription={loadDescription}
        improve={improve}
        marks={marks}
        onMark={onMark}
        onShortMark={onShortMark}
        onCommit={onCommit}
      />
      {visibleMarks.length > limit && (
        <button
          type="button"
          className="btn-secondary mark-more"
          onClick={() => setLimit((current) => current + PAGE_SIZE)}
        >
          {t.showMore}
        </button>
      )}
    </>
  );
}

/** Tabs above the feed: the server feed, or the marked jobs of one kind. */
export function FeedTabs({
  owner = null,
  items,
  count,
  country,
  lang,
  skills,
  feedKey,
  markedJobsAction,
  resultsCount,
  sort,
  pager,
  empty,
  details,
  resume,
  loadDescription,
  improve,
}: Props) {
  const t = messages(lang);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const marks = useMarks();
  const [tab, setTab] = useState<{ feedKey: string; view: View }>({ feedKey, view: "all" });
  if (tab.feedKey !== feedKey) setTab({ feedKey, view: "all" });
  const view: View = tab.feedKey === feedKey ? tab.view : "all";
  const pendingFocus = useRef<PendingFocus | null>(null);

  const refreshFeed = useCallback(() => {
    startTransition(() => router.refresh());
  }, [router]);
  useAccountSync(owner, refreshFeed);

  // On load the cookie may be gone; on an open page a postponed job may have come back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: marks are read from the storage
  useEffect(() => {
    if (syncHiddenCookie(Date.now())) refreshFeed();
  }, [marks, refreshFeed]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== MARKS_KEY) return;
      syncHiddenCookie(Date.now());
      refreshFeed();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refreshFeed]);

  const handleChange = useCallback(
    (card: FeedItem | Mark, kind: MarkKind) => {
      // The card leaves this list, so keyboard focus has to move to its neighbour.
      pendingFocus.current = null;
      const button = document.activeElement?.closest<HTMLElement>(`[data-mark="${kind}"]`);
      const cardElement = button?.closest<HTMLElement>(".job-card");
      const grid = cardElement?.closest<HTMLElement>(".cards");
      if (cardElement && grid && (view !== "all" || isAwayKind(kind))) {
        const index = [...grid.querySelectorAll(".job-card")].indexOf(cardElement);
        pendingFocus.current = { kind, card: cardElement, grid, index };
      }

      const keys = cardKeys(card);
      const current = findMark(marks, keys);
      const words = messages(lang).marks;

      const undo = (change: MarkChange) => {
        pendingFocus.current = null;
        if (undoMark(change)) refreshFeed();
        else showToast(words.saveFailed, { error: true });
      };

      if (current?.kind === kind) {
        const result = removeMark(card);
        if (!result.ok) {
          pendingFocus.current = null;
          showToast(words.saveFailed, { error: true });
          return false;
        }
        showToast(words.removed, {
          action: { label: words.undo, run: () => undo(result.change) },
        });
        if (isAwayKind(current.kind)) refreshFeed();
        return;
      }

      const result = setMark(card, kind);
      if (!result.ok) {
        pendingFocus.current = null;
        showToast(words.saveFailed, { error: true });
        return false;
      }
      const text =
        kind === "applied"
          ? words.markedApplied
          : kind === "later"
            ? words.hiddenUntil(
                formatMarkDate((result.change.after?.at ?? Date.now()) + LATER_MS, lang),
              )
            : words.jobHidden;
      showToast(text, {
        action: { label: words.undo, run: () => undo(result.change) },
      });
      if (isAwayKind(kind) || result.change.before.some(isAwayMark)) refreshFeed();
    },
    [marks, lang, refreshFeed, view],
  );

  const awayCount = items.reduce(
    (total, item) => (isAwayMark(findMark(marks, cardKeys(item))) ? total + 1 : total),
    0,
  );
  const counts: Record<View, number> = {
    all: Math.max(0, count - awayCount),
    later: 0,
    applied: 0,
    hidden: 0,
  };
  for (const mark of marks) counts[mark.kind] += 1;

  // JobList calls this after every commit: with view transitions the card leaves the page
  // later than the mark changes, and focus must not land on a card that is about to go.
  const moveFocus = useCallback(() => {
    const pending = pendingFocus.current;
    if (pending === null || pending.card.isConnected) return;
    pendingFocus.current = null;
    const cards = pending.grid.querySelectorAll<HTMLElement>(".job-card");
    const target = cards[pending.index] ?? cards[pending.index - 1];
    const control = target?.querySelector<HTMLElement>(`[data-mark="${pending.kind}"]`);
    if (control !== undefined && control !== null) {
      control.focus();
      return;
    }
    const emptyNode = pending.grid.querySelector<HTMLElement>(".mark-empty");
    if (emptyNode !== null) {
      emptyNode.focus();
      return;
    }
    document.querySelector<HTMLElement>('.mark-views [aria-pressed="true"]')?.focus();
  }, []);

  const labels: Record<View, string> = {
    all: t.marks.views.all,
    later: t.marks.views.later,
    applied: t.marks.views.applied,
    hidden: t.marks.views.hidden,
  };

  return (
    <>
      <div className="results">
        {view === "all" && resultsCount}
        {/* biome-ignore lint/a11y/useSemanticElements: the tab bar is a group of buttons, not a form fieldset */}
        <div className="mark-views" role="group" aria-label={t.marks.lists}>
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              className="mark-btn"
              aria-pressed={view === key}
              onClick={() => setTab({ feedKey, view: key })}
            >
              {labels[key]} <span className="count">{counts[key]}</span>
            </button>
          ))}
        </div>
        {view === "all" && sort}
      </div>
      {view === "all" ? (
        items.length === 0 ? (
          empty
        ) : (
          <>
            <JobList
              items={items}
              country={country}
              lang={lang}
              details={details}
              resume={resume}
              loadDescription={loadDescription}
              improve={improve}
              marks={marks}
              onMark={handleChange}
              onCommit={moveFocus}
            />
            {pager}
          </>
        )
      ) : (
        <MarkedList
          key={`${view}|${country}|${skills.join("\u0000")}`}
          view={view}
          marks={marks}
          country={country}
          lang={lang}
          skills={skills}
          markedJobsAction={markedJobsAction}
          details={details}
          resume={resume}
          loadDescription={loadDescription}
          improve={improve}
          onMark={handleChange}
          onShortMark={handleChange}
          onCommit={moveFocus}
        />
      )}
    </>
  );
}
