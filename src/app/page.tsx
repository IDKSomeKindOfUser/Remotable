import { Search } from "lucide-react";
import { cookies } from "next/headers";
import { type CSSProperties, Fragment } from "react";
import { profileForSession } from "@/account/profile";
import { SESSION_COOKIE } from "@/account/session";
import { accountSettings } from "@/account/settings";
import { sharedDatabase } from "@/db/client";
import { LANG_COOKIE, type Lang, messages, parseLang } from "@/i18n/messages";
import { buildFeed } from "@/jobs/feed";
import { cachedFeedJobs } from "@/jobs/feed-cache";
import type { Verdict } from "@/jobs/verdict";
import { EMPTY_DETAILS } from "@/letters/details";
import { parseUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";
import { AccountControls } from "./_components/account-controls";
import { countryName } from "./_components/countries";
import { FeedFilters } from "./_components/feed-filters";
import { FeedForm } from "./_components/feed-form";
import { SOURCE_HOMES, SOURCE_LABELS } from "./_components/format";
import { JobList } from "./_components/job-list";
import { LangToggle } from "./_components/lang-toggle";
import { SkillsEditor } from "./_components/skills-editor";
import { ThemeToggle } from "./_components/theme-toggle";
import { TopMissing } from "./_components/top-missing";
import {
  deleteAccountAction,
  improveLetterAction,
  jobDescriptionAction,
  saveProfileAction,
  signOutAction,
} from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DEFAULT_COUNTRY = "KG";
const BOARDS = (Object.keys(SOURCE_HOMES) as (keyof typeof SOURCE_HOMES)[]).flatMap((source) => {
  const home = SOURCE_HOMES[source];
  return home ? [{ source, home }] : [];
});
const TELEGRAM_CHANNELS = ["Remoteit", "remotejobss"];
const VERDICTS: Verdict[] = ["fit", "maybe", "no"];

/** A count that rolls to its new value when the filters change; see .count in globals.css. */
function Count({ value }: { value: number }) {
  return (
    <span className="count" style={{ "--count": value } as CSSProperties}>
      <span className="count-value">{value}</span>
    </span>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function many(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Two letters and known to the country list, otherwise Kyrgyzstan. */
function parseCountry(raw: string | undefined, lang: Lang): string {
  const code = (raw ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || countryName(code, lang) === undefined) return DEFAULT_COUNTRY;
  return code;
}

/** A positive finite amount, otherwise no salary filter. */
function parseSalary(raw: string | undefined): number | null {
  const value = Number((raw ?? "").trim());
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseVerdicts(values: string[]): Verdict[] {
  const seen = new Set<Verdict>();
  for (const value of values) {
    if (VERDICTS.includes(value as Verdict)) seen.add(value as Verdict);
  }
  return [...seen];
}

const PAGE_SIZE = 24;

function pageHref(params: Record<string, string | string[] | undefined>, page: number): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "page") continue;
    for (const item of many(value)) next.append(key, item);
  }
  if (page > 1) next.set("page", String(page));
  const text = next.toString();
  return text === "" ? "/" : `/?${text}`;
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const t = messages(lang);

  const query = (first(params.q) ?? "").trim();
  const country = parseCountry(first(params.country), lang);
  const verdicts = parseVerdicts(many(params.verdict));
  const seniority = [...new Set(many(params.level).filter((level) => level !== ""))];
  const db = await sharedDatabase();
  const settings = accountSettings();
  const account = settings
    ? await profileForSession(db, cookieStore.get(SESSION_COOKIE)?.value, settings.key).catch(
        (error: unknown) => {
          console.error("Could not read the signed-in profile", error);
          return null;
        },
      )
    : null;
  const skillsAccount = account
    ? {
        resume: account.profile.resume,
        details: account.profile.details,
        onSave: saveProfileAction,
        onDelete: deleteAccountAction,
      }
    : undefined;
  const skills = account
    ? account.profile.skills
    : parseUserSkills(cookieStore.get(USER_SKILLS_COOKIE)?.value);
  const sortParam = first(params.sort);
  const sort = sortParam === "new" || sortParam === "salary" ? sortParam : "fit";
  const minSalary = parseSalary(first(params.salary));

  const requested = Number.parseInt(first(params.page) ?? "1", 10);

  const jobs = await cachedFeedJobs(db);
  const feed = buildFeed(
    jobs,
    { country, skills },
    { query, country, verdicts, seniority, sort, minSalary },
  );

  const pages = Math.max(1, Math.ceil(feed.items.length / PAGE_SIZE));
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  const shown = feed.items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <header className="band-header">
        <div className="wrap header-inner">
          <a className="wordmark" href="/" aria-label="Remotable">
            <svg
              className="wordmark-mark"
              viewBox="0 0 32 32"
              width="30"
              height="30"
              aria-hidden="true"
            >
              <rect width="32" height="32" rx="8" />
              <path d="M11 24V14.5c0-2.5 2-4.5 4.5-4.5H18" />
              <circle cx="21.5" cy="22" r="2.6" />
            </svg>
            <span>
              remotable<span className="wordmark-dot">.</span>
            </span>
          </a>
          <AccountControls
            lang={lang}
            enabled={settings !== null}
            login={account?.login ?? null}
            signOut={signOutAction}
          />
          <LangToggle lang={lang} />
          <ThemeToggle lang={lang} />
        </div>
      </header>
      {first(params.signin) === "failed" && (
        <p className="wrap account-error" role="alert">
          {t.account.signInFailed}
        </p>
      )}

      <FeedForm>
        <section className="hero">
          <div className="wrap hero-inner">
            <h1 className="hero-title">{t.page.heroTitle}</h1>
            <p className="hero-sub">
              {t.page.jobsFrom(feed.total, t.page.sourceCount(Object.keys(SOURCE_LABELS).length))}
            </p>

            <div className="search-field">
              <Search className="search-icon" size={18} strokeWidth={1.75} aria-hidden />
              <label className="visually-hidden" htmlFor="q">
                {t.page.searchLabel}
              </label>
              <input
                id="q"
                type="search"
                name="q"
                defaultValue={query}
                placeholder={t.page.searchPlaceholder}
              />
              <button className="visually-hidden" type="submit" tabIndex={-1}>
                {t.page.searchButton}
              </button>
            </div>
          </div>
        </section>

        <main className="wrap page">
          <div className="layout">
            <aside className="sidebar">
              <FeedFilters
                lang={lang}
                country={country}
                verdicts={verdicts}
                verdictCounts={feed.verdictCounts}
                levels={feed.seniorities}
                seniority={seniority}
                skills={skills}
                minSalary={minSalary}
                account={skillsAccount}
              >
                <TopMissing lang={lang} skills={feed.topMissing} />
              </FeedFilters>
            </aside>

            <div className="main-col">
              {skills.length === 0 && (
                <div className="skills-hint">
                  <SkillsEditor lang={lang} skills={skills} account={skillsAccount} />
                </div>
              )}
              <div className="results">
                <span className="results-count">
                  {t.page.results(
                    <Count key="shown" value={feed.items.length} />,
                    <Count key="total" value={feed.total} />,
                  )}
                </span>
                <div className="sort-control">
                  <label className="sort-label" htmlFor="sort">
                    {t.page.sortLabel}
                  </label>
                  <select className="sort-select" id="sort" name="sort" defaultValue={sort}>
                    <option value="fit">{t.page.sortBest}</option>
                    <option value="new">{t.page.sortNewest}</option>
                    <option value="salary">{t.page.sortSalary}</option>
                  </select>
                </div>
              </div>

              {feed.items.length > 0 ? (
                <>
                  <JobList
                    items={shown}
                    country={country}
                    lang={lang}
                    details={account ? (account.profile.details ?? EMPTY_DETAILS) : undefined}
                    loadDescription={jobDescriptionAction}
                    improve={account ? improveLetterAction : undefined}
                  />
                  {pages > 1 && (
                    <nav className="pager" aria-label={t.page.pagesLabel}>
                      {page > 1 && <a href={pageHref(params, page - 1)}>{t.page.previous}</a>}
                      <span className="num">{t.page.pageOf(page, pages)}</span>
                      {page < pages && <a href={pageHref(params, page + 1)}>{t.page.next}</a>}
                    </nav>
                  )}
                </>
              ) : jobs.length === 0 ? (
                <div className="empty">
                  <h2 className="empty-title">{t.page.emptyTitle}</h2>
                  <p className="empty-text">
                    {t.page.emptyText.split("npm run collect")[0]}
                    <code>npm run collect</code>
                    {t.page.emptyText.split("npm run collect")[1]}
                  </p>
                </div>
              ) : (
                <div className="empty">
                  <h2 className="empty-title">{t.page.noMatchTitle}</h2>
                  <p className="empty-text">{t.page.noMatchText}</p>
                  <a className="clear-link" href="/">
                    {t.page.clearFilters}
                  </a>
                </div>
              )}
            </div>
          </div>
        </main>
      </FeedForm>

      <footer className="wrap site-footer">
        <h2 className="footer-title">{t.footer.title}</h2>
        <p className="footer-text">
          {BOARDS.map(({ source, home }, index) => (
            <Fragment key={source}>
              {index > 0 && ", "}
              <a href={home}>{SOURCE_LABELS[source]}</a>
            </Fragment>
          ))}
          {t.footer.rest}{" "}
          {TELEGRAM_CHANNELS.map((channel, index) => (
            <Fragment key={channel}>
              {index > 0 && ", "}
              <a href={`https://t.me/${channel}`}>@{channel}</a>
            </Fragment>
          ))}
          . {t.footer.originals}
        </p>
      </footer>
    </>
  );
}
