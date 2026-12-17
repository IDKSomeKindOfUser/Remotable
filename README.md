<img src="src/app/icon.svg" width="64" height="64" alt="">

# Remotable

Remote tech jobs from boards around the world, checked against your own stack.

[Русский](README.ru.md)

![Remotable: out of thousands of jobs, only the ones that fit remain](docs/remotable.gif)

[Watch as MP4](docs/remotable.mp4)

I made it for developers outside the US and EU. Too many "remote" jobs turn out to be US-only once you read the whole posting, and skimming fifty of them a day to find that out gets old.

Pick your country and the skills you have. Every job gets one of three verdicts, "You fit", "Worth a try" or "Not a fit", with the matching and missing skills shown next to it. A job that does not hire in your country is always "Not a fit", however good the skill match is. No account is needed: your skills are kept in a cookie and the filters in the page address. Signing in with GitHub is optional and keeps your skills on any device.

The site is in English and Russian, with a light and a dark theme.

## How the verdict works

1. A collector reads the job boards once a day and stores the jobs in Postgres.
2. Skills are pulled out of each title and description with a catalog of names and aliases, so "React.js", "ReactJS" and "React" count as one skill. Skills listed as required weigh more than nice-to-have ones.
3. The country rules come from the job's location: worldwide, a list of countries, or unknown.
4. The page compares your skills and country with each job and sorts the feed by skill match.

There is no language model in the loop yet. Everything above is rules and a catalog, so the same job always gets the same verdict.

You can also paste your resume or drop a PDF to fill in your skills. Without an account the text is read in the browser and never sent to the server. If you are signed in, the site saves the resume text with your skills so you don't have to paste it again. It is encrypted with AES-256-GCM before it reaches the database, and only your own session can read it back. "Delete my data" in the skills dialog removes the account, the skills and the resume in one go.

## Sources

Himalayas, We Work Remotely, Hacker News "Who is hiring", Remote OK, Arbeitnow, AI Dev Jobs, Level, Artificial Intelligence Jobs, the careers pages of a few companies, and the Telegram channels @Remoteit and @remotejobss.

Every job links back to its original posting, and the page footer links to each board. Full descriptions are stored for skill matching but not shown on the site. Expired jobs are deleted. The same vacancy posted on two boards is kept once.

## Stack

Next.js, TypeScript, PostgreSQL with Drizzle, Zod, Vitest, Biome. Production runs on Vercel with a Neon database; GitHub Actions runs the checks and the daily collection.

## Running it locally

Requires Node.js 24.

```sh
npm ci
npm run collect   # fills a local database in .data/pglite
npm run dev       # http://localhost:3000
```

Without `DATABASE_URL` the app uses PGlite, an in-process Postgres stored in `.data/`, so no database server is needed. With `DATABASE_URL` set, both the collector and the site use that server. Only the collector and `scripts/migrate.ts` create or change tables.

Sign-in stays off until three variables are set: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` from a GitHub OAuth App, and `RESUME_KEY`, 32 random bytes in base64 (`openssl rand -base64 32`). The OAuth App's callback URL is `<site>/auth/github/callback`, so local development needs a second app pointing at `http://localhost:3000/auth/github/callback`. If `RESUME_KEY` changes, resumes saved with the old key can no longer be read.

```sh
npm test          # Vitest, on saved responses from every source, no network
npm run lint      # Biome
npm run typecheck
```

## Evals

Unit tests only cover cases I thought of myself. To see how often the parser is wrong on real postings, `evals/jobs.json` holds 50 jobs, five from each source. I read every one in full and wrote down the right answer: skills, salary, level, countries and whether it is US-only. The labeling rules are in [evals/README.md](evals/README.md).

```sh
npm run eval              # the 34 jobs used for tuning, with a table of mismatches
npm run eval -- --holdout # the other 16, only to check that nothing got worse
npm run eval -- --check   # fails if a metric drops below its threshold
```

CI runs `--check` on every push. The thresholds are in `evals/config.json`. The 16 held-out jobs are never used to decide what to change, so they show whether a fix helps in general or only on the jobs I looked at.

Current scores on the tuning set:

| Metric | Score |
| --- | --- |
| Skills, precision / recall | 83.7% / 96.3% |
| Salary exact | 100% |
| Level exact | 91.2% |
| Countries exact | 94.1% |
| "Can someone in Kyrgyzstan apply" | 100% |
| Same verdict as the labeled answer | 94.1% |

Two counts matter more than the percentages. On this set the program invents no salaries and shows no job as a match when the labeled answer excludes the candidate's country.

Fifty jobs is a small set, so a single job moves a score by 2 to 3 points. I read the numbers as a direction, not as a precise accuracy.

### Rules vs. a free LLM

I also checked whether a language model reads postings better than the hand-written rules. `npm run eval:llm` sends each job to a free model on [Kilo Gateway](https://kilo.ai) (no key needed) and scores the reply with the same metrics. Replies are cached in `.data/evals-llm`, so an interrupted run picks up where it stopped. "Hybrid" takes skills from the model and everything else from the rules.

Tuning set, Nemotron 3.5 Super, three runs (± is half the spread between runs):

| Metric | Rules | Model alone | Hybrid |
| --- | --- | --- | --- |
| Skills precision | 83.7% | 94.7 ± 2.2% | 91.8 ± 3.2% |
| Skills recall | 96.3% | 86.7 ± 3.8% | 97.5% |
| "Required" flag on skills | 74.7% | 93.1 ± 3.8% | 91.9 ± 4.8% |
| Countries exact | 94.1% | 78.4% | 94.1% |
| "Can someone in Kyrgyzstan apply" | 100% | 84.3% | 100% |
| Same verdict | 94.1% | 92.2% | 98.0 ± 1.5% |
| False "you match" | 0 | 2.7 | 0 |

On its own the model is worse than the rules at places and shows a few jobs as a match when they aren't. For skills it is better, mostly at telling required skills from nice-to-have ones. On the held-out set (one run) the hybrid matched the rules on skills precision (77.1% vs. 76.5%) and got the verdict right on all 16 jobs, against 15 for the rules. Nemotron 3 Ultra did worse on skills precision (68.6% in the hybrid).

The free model is slow and not always there. The median reply took 19 seconds, about 6% of replies came back empty, and Kilo allows 200 requests an hour per IP. That rules out calling it while someone waits for a page. It does fit the nightly collection job, with the rules as a fallback.

The nightly collection does this now. It asks `nvidia/nemotron-3.5-super-vl:free` about jobs that have no stored answer, newest first, at most 150 a run and for no longer than 15 minutes. Each answer is saved and replaces the rule-based skills. A broken reply, a 429 or three failures in a row leave the rules in place, and collection carries on.

## Automation

- `.github/workflows/ci.yml` runs lint, typecheck, tests and `npm run eval -- --check` on every push to `main` and on pull requests.
- `.github/workflows/collect.yml` collects jobs every day at 03:17 UTC and on demand. It needs the `DATABASE_URL` repository secret. A source that fails is listed in the run log and marks the run red; jobs from the other sources are still saved.
- `.github/workflows/migrate.yml` applies new migrations to that database when a push to `main` changes `drizzle/`.

## License

No license yet: all rights reserved. Job listings belong to their boards and employers.
