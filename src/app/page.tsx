import { Search } from "lucide-react";
import { cookies } from "next/headers";
import { openDatabase } from "@/db/client";
import { buildFeed, loadFeedJobs } from "@/jobs/feed";
import type { Verdict } from "@/jobs/verdict";
import { parseUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";
import { countryName } from "./_components/countries";
import { FeedFilters } from "./_components/feed-filters";
import { JobCard } from "./_components/job-card";
import { TopMissing } from "./_components/top-missing";

export const dynamic = "force-dynamic";

const DEFAULT_COUNTRY = "KG";
const SOURCES = "Himalayas, We Work Remotely, Hacker News";
const VERDICTS: Verdict[] = ["fit", "maybe", "no"];

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function many(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Two letters and known to the country list, otherwise Kyrgyzstan. */
function parseCountry(raw: string | undefined): string {
  const code = (raw ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || countryName(code) === undefined) return DEFAULT_COUNTRY;
  return code;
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

  const query = (first(params.q) ?? "").trim();
  const country = parseCountry(first(params.country));
  const verdicts = parseVerdicts(many(params.verdict));
  const seniority = [...new Set(many(params.level).filter((level) => level !== ""))];
  const skills = parseUserSkills((await cookies()).get(USER_SKILLS_COOKIE)?.value);
  const sort = first(params.sort) === "fit" ? "fit" : "new";

  const requested = Number.parseInt(first(params.page) ?? "1", 10);

  const db = await openDatabase(".data/pglite");
  const jobs = await loadFeedJobs(db);
  const feed = buildFeed(jobs, { country, skills }, { query, country, verdicts, seniority, sort });

  const pages = Math.max(1, Math.ceil(feed.items.length / PAGE_SIZE));
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  const shown = feed.items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <header className="band-header">
        <div className="wrap header-inner">
          <a className="wordmark" href="/">
            Remotable
          </a>
        </div>
      </header>

      <form className="page-form" method="get" action="/">
        <section className="hero">
          <div className="wrap hero-inner">
            <h1 className="hero-title">Remote tech jobs that fit your stack</h1>
            <p className="hero-sub">
              <span className="num">{feed.total}</span> jobs from {SOURCES}
            </p>

            <div className="search-field">
              <Search className="search-icon" size={18} strokeWidth={1.75} aria-hidden />
              <label className="visually-hidden" htmlFor="q">
                Search by job title or company
              </label>
              <input
                id="q"
                type="search"
                name="q"
                defaultValue={query}
                placeholder="Search title or company"
              />
              <button className="btn-primary search-button" type="submit">
                Search
              </button>
            </div>
          </div>
        </section>

        <main className="wrap page">
          <div className="layout">
            <aside className="sidebar">
              <FeedFilters
                country={country}
                verdicts={verdicts}
                verdictCounts={feed.verdictCounts}
                levels={feed.seniorities}
                seniority={seniority}
                skills={skills}
              />
              <TopMissing skills={feed.topMissing} />
            </aside>

            <div className="main-col">
              <div className="results">
                <span className="results-count">
                  {feed.items.length} of {feed.total} jobs
                </span>
                <div className="sort-control">
                  <label className="sort-label" htmlFor="sort">
                    Sort
                  </label>
                  <select className="sort-select" id="sort" name="sort" defaultValue={sort}>
                    <option value="new">Newest</option>
                    <option value="fit">Best match</option>
                  </select>
                  <button className="sort-apply" type="submit" aria-label="Apply sort order">
                    Apply
                  </button>
                </div>
              </div>

              {feed.items.length > 0 ? (
                <>
                  <div className="cards">
                    {shown.map((item) => (
                      <JobCard
                        key={`${item.job.source}-${item.job.externalId}`}
                        item={item}
                        country={country}
                      />
                    ))}
                  </div>
                  {pages > 1 && (
                    <nav className="pager" aria-label="Pages">
                      {page > 1 && <a href={pageHref(params, page - 1)}>Previous</a>}
                      <span className="num">
                        Page {page} of {pages}
                      </span>
                      {page < pages && <a href={pageHref(params, page + 1)}>Next</a>}
                    </nav>
                  )}
                </>
              ) : jobs.length === 0 ? (
                <div className="empty">
                  <h2 className="empty-title">No jobs yet</h2>
                  <p className="empty-text">
                    Run <code>npm run collect</code> to fill the database.
                  </p>
                </div>
              ) : (
                <div className="empty">
                  <h2 className="empty-title">No jobs match</h2>
                  <p className="empty-text">Try clearing the search or the filters.</p>
                  <a className="clear-link" href="/">
                    Clear filters
                  </a>
                </div>
              )}
            </div>
          </div>
        </main>
      </form>
    </>
  );
}
