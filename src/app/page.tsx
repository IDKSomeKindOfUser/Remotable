import { cookies } from "next/headers";
import { type CSSProperties, Fragment } from "react";
import { accountForSession } from "@/account/profile";
import { SESSION_COOKIE, validateSession } from "@/account/session";
import { accountSettings } from "@/account/settings";
import { sharedDatabase } from "@/db/client";
import { LANG_COOKIE, type Lang, messages, parseLang } from "@/i18n/messages";
import { buildFeed, withSendContacts } from "@/jobs/feed";
import { cachedFeedJobs } from "@/jobs/feed-cache";
import type { JobLanguage, WorkFormat } from "@/jobs/job";
import { checkSalary } from "@/jobs/salary-input";
import type { Verdict } from "@/jobs/verdict";
import { EMPTY_DETAILS, withGithub } from "@/letters/details";
import { packSend } from "@/letters/pack";
import { HIDDEN_COOKIE, parseHidden } from "@/marks/marks";
import { parseUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";
import { TELEGRAM_CHANNELS } from "@/sources/telegram";
import { AccountControls } from "./_components/account-controls";
import { countryName } from "./_components/countries";
import { FeedFilters } from "./_components/feed-filters";
import { FeedForm } from "./_components/feed-form";
import { FeedTabs } from "./_components/feed-tabs";
import { SOURCE_HOMES, SOURCE_LABELS } from "./_components/format";
import { LangToggle } from "./_components/lang-toggle";
import { SearchField } from "./_components/search-field";
import { SelectBox } from "./_components/select-box";
import { SkillsEditor } from "./_components/skills-editor";
import { ThemeToggle } from "./_components/theme-toggle";
import { TopMissing } from "./_components/top-missing";
import {
  deleteAccountAction,
  improveLetterAction,
  jobDescriptionAction,
  markedJobsAction,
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
const VERDICTS: Verdict[] = ["fit", "maybe", "no"];
const FORMATS: WorkFormat[] = ["remote", "hybrid", "office"];
const AGE_OPTIONS = [3, 7, 14, 30];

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

function parseVerdicts(values: string[]): Verdict[] {
  const seen = new Set<Verdict>();
  for (const value of values) {
    if (VERDICTS.includes(value as Verdict)) seen.add(value as Verdict);
  }
  return [...seen];
}

function parseFormats(values: string[]): WorkFormat[] {
  const seen = new Set<WorkFormat>();
  for (const value of values) {
    if (FORMATS.includes(value as WorkFormat)) seen.add(value as WorkFormat);
  }
  return [...seen];
}

function parseLanguage(raw: string | undefined): JobLanguage | undefined {
  return raw === "ru" || raw === "en" ? raw : undefined;
}

/** One of the offered age limits in days, otherwise no age filter. */
function parseAge(raw: string | undefined): number | null {
  const value = (raw ?? "").trim();
  return AGE_OPTIONS.find((days) => String(days) === value) ?? null;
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

/** The search params as text; a new key makes the tabs switch back to All. */
function feedKeyOf(params: Record<string, string | string[] | undefined>): string {
  const next = new URLSearchParams();
  for (const key of Object.keys(params).sort()) {
    for (const item of many(params[key])) next.append(key, item);
  }
  return next.toString();
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const t = messages(lang);

  const query = (first(params.q) ?? "").trim();
  const country = parseCountry(first(params.country), lang);
  const verdicts = parseVerdicts(many(params.verdict));
  const formats = parseFormats(many(params.format));
  const language = parseLanguage(first(params.language));
  const seniority = [...new Set(many(params.level).filter((level) => level !== ""))];
  const db = await sharedDatabase();
  const settings = accountSettings();
  const account = settings
    ? await accountForSession(db, cookieStore.get(SESSION_COOKIE)?.value, settings.key).catch(
        (error: unknown) => {
          console.error("Could not read the signed-in profile", error);
          return null;
        },
      )
    : null;
  const session = account
    ? await validateSession(db, cookieStore.get(SESSION_COOKIE)?.value).catch((error: unknown) => {
        console.error("Could not read the session", error);
        return null;
      })
    : null;
  const owner = session === null ? null : String(session.userId);
  const skillsAccount = account
    ? {
        resume: account.profile.resume,
        details: account.profile.details,
        login: account.login,
        version: account.version,
        onSave: saveProfileAction,
        onDelete: deleteAccountAction,
      }
    : undefined;
  const skills = account
    ? account.profile.skills
    : parseUserSkills(cookieStore.get(USER_SKILLS_COOKIE)?.value);
  const sortParam = first(params.sort);
  const sort = sortParam === "new" || sortParam === "salary" ? sortParam : "fit";
  const minSalary = checkSalary(first(params.salary) ?? "").value;
  const maxAgeDays = parseAge(first(params.age));

  const requested = Number.parseInt(first(params.page) ?? "1", 10);

  const now = new Date();
  const jobs = await cachedFeedJobs(db);
  const feed = buildFeed(
    jobs,
    { country, skills },
    { query, country, verdicts, formats, language, seniority, sort, minSalary, maxAgeDays },
    {
      group: true,
      now,
      hidden: parseHidden(cookieStore.get(HIDDEN_COOKIE)?.value, now.getTime()),
    },
  );

  const pages = Math.max(1, Math.ceil(feed.items.length / PAGE_SIZE));
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  const shown = packSend(
    await withSendContacts(db, feed.items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)),
  );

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
            owner={owner}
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

            <SearchField lang={lang} defaultValue={query} />
          </div>
        </section>

        <main className="wrap page">
          <div className="layout">
            {/* Focusable so the keyboard can scroll it when the filters are taller than the screen. */}
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll container needs a tab stop */}
            <aside className="sidebar" aria-label={t.filters.title} tabIndex={0}>
              <FeedFilters
                lang={lang}
                country={country}
                verdicts={verdicts}
                formats={formats}
                language={language}
                verdictCounts={feed.verdictCounts}
                levels={feed.seniorities}
                seniority={seniority}
                skills={skills}
                minSalary={minSalary}
                salaryText={first(params.salary)}
                maxAgeDays={maxAgeDays}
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
              <FeedTabs
                owner={owner}
                items={shown}
                count={feed.items.length}
                country={country}
                lang={lang}
                skills={skills}
                feedKey={feedKeyOf(params)}
                markedJobsAction={markedJobsAction}
                resultsCount={
                  <span className="results-count">
                    {t.page.results(
                      <Count key="shown" value={feed.items.length} />,
                      <Count key="total" value={feed.total} />,
                    )}
                  </span>
                }
                sort={
                  <div className="sort-control">
                    <label className="sort-label" htmlFor="sort">
                      {t.page.sortLabel}
                    </label>
                    <SelectBox
                      className="sort-select"
                      id="sort"
                      name="sort"
                      defaultValue={sort}
                      label={t.page.sortLabel}
                    >
                      <option value="fit">{t.page.sortBest}</option>
                      <option value="new">{t.page.sortNewest}</option>
                      <option value="salary">{t.page.sortSalary}</option>
                    </SelectBox>
                  </div>
                }
                pager={
                  pages > 1 ? (
                    <nav className="pager" aria-label={t.page.pagesLabel}>
                      {page > 1 && <a href={pageHref(params, page - 1)}>{t.page.previous}</a>}
                      <span className="num">{t.page.pageOf(page, pages)}</span>
                      {page < pages && <a href={pageHref(params, page + 1)}>{t.page.next}</a>}
                    </nav>
                  ) : undefined
                }
                empty={
                  jobs.length === 0 ? (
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
                  )
                }
                details={
                  account
                    ? withGithub(account.profile.details ?? EMPTY_DETAILS, account.login)
                    : undefined
                }
                resume={account?.profile.resume ?? null}
                loadDescription={jobDescriptionAction}
                improve={account ? improveLetterAction : undefined}
              />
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
