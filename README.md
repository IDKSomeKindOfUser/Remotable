<p align="center">
  <img src="docs/remotable-en.webp" alt="Remotable: a resume turns into skills, jobs get verdicts, a cover letter gets one paragraph from the AI" width="100%">
</p>

<h1 align="center">Remotable</h1>

<p align="center">
  Remote tech jobs from ten boards, checked against your skills<br>
  and against the country you live in.
</p>

<p align="center">
  <a href="https://remotable-beta.vercel.app"><b>Open the site</b></a>
  &nbsp;·&nbsp;
  <a href="README.ru.md">Русский</a>
</p>

<p align="center"><img src="docs/divider.svg" width="320" alt=""></p>

<p align="center">
  <img src="docs/screens-en.webp" alt="The job feed with verdicts, in the light and the dark theme" width="100%">
</p>

<p align="center"><img src="docs/divider.svg" width="320" alt=""></p>

## Why it exists

I made it for developers outside the US and EU. Too many "remote" jobs turn out to be US-only once you read the whole posting, and reading fifty of them a day to find that out gets old.

## What it does

Paste your resume or drop a PDF and the site finds your skills in it. The catalog knows 142 skills and their aliases, so "React.js", "ReactJS" and "React" count as one. You can add or remove skills by hand, then pick your country.

Every job gets one of three verdicts: "You fit", "Worth a try" or "Not a fit", with the matching and the missing skills next to it. Required skills count twice as much as nice-to-have ones. If a job doesn't hire in your country, it's "Not a fit", however good the skill match is.

You can also:

- filter by verdict, level and minimum salary (salaries in other currencies are converted to US dollars a year)
- search by job title or company
- open a job and get a cover letter made from your own facts: the skills you share with the posting, a line about the required ones you don't have yet, your country and time zone
- see which missing skills come up most often in the jobs on screen
- switch between English and Russian, and between a light and a dark theme

Jobs are collected every night from Himalayas, We Work Remotely, Hacker News "Who is hiring", Remote OK, Arbeitnow, AI Dev Jobs, Level, Artificial Intelligence Jobs, a few company career pages and several public Telegram channels listed in the site footer. Each job links to its original posting. A vacancy posted on two boards is kept once, and expired ones are deleted.

## The AI part

A language model does two things here. Both use the free `nvidia/nemotron-3.5-super-vl:free` through [Kilo Gateway](https://kilo.ai).

The first is reading jobs. During the nightly collection it reads new postings and lists the skills they ask for, marking which ones are required. It handles up to 150 jobs a run, newest first. Its answer replaces the rule-based skills. If the model is down, answers with garbage or hits the rate limit, the rules stay in place and the collection goes on.

The second is the cover letter. If you're signed in, "Improve with AI" adds one paragraph of two or three sentences after the opening. The rest of the letter is still the template built from your facts.

![A cover letter gets one extra paragraph from the AI](docs/letter-en.gif)

- The paragraph can only use skills and facts that are already in your profile and in the posting. A reply that invents a skill, a number or a country is thrown away.
- It works once per letter, 5 times an hour per person and 200 times a day for the whole site.
- If the model doesn't answer, you keep the template letter and nothing breaks.

## Your data

You don't need an account. Your skills are kept in a cookie and the filters in the page address. Without an account, a resume is read in your browser and never sent to the server.

Signing in with GitHub keeps your skills, resume and letter details on any device. The resume and the letter details are encrypted with AES-256-GCM before they reach the database. "Delete my data" in the skills dialog removes the account, the sessions and everything saved, in one go.

## How it's checked

Unit tests only cover cases I thought of. To see how often the parser is wrong on real postings, `evals/jobs.json` holds 50 jobs from all ten sources, each labeled by hand against the full posting: skills, salary, level, countries and whether it's US-only. 34 of them are used for tuning. The other 16 are held out and are never used to decide what to change. CI fails if a metric drops below its threshold in `evals/config.json`.

Scores on the tuning set, rules only:

| Metric | Score |
| --- | --- |
| Skills, precision / recall | 83.7% / 96.3% |
| Salary exact | 100% |
| Level exact | 91.2% |
| Countries exact | 94.1% |
| "Can someone in Kyrgyzstan apply" | 100% |
| Same verdict as the labeled answer | 94.1% |

On this set the program invents no salaries and shows no job as a match when the labeled answer excludes the candidate's country. Fifty jobs is a small set, and one job moves a score by 2 to 3 points, so I read these numbers as a direction.

`npm run eval:llm` runs the same metrics with the model. On its own the model is worse than the rules at countries (78.4% against 94.1%) but better at skills precision (94.7%) and at telling required skills from nice-to-have ones (93.1% against 74.7%). That's why it only reads skills, and countries, salary and level still come from the rules. With this split the verdict matched the labeled answer in 98% of the tuning jobs and in all 16 held-out ones.

## How it's built

Next.js and TypeScript, PostgreSQL with Drizzle, Zod for validation, Vitest and Biome. The site runs on Vercel with a Neon database.

- `src/sources/` has one parser per job board
- `src/skills/` has the skill catalog, the resume reader and the model calls
- `src/jobs/` has the verdict, salaries and the feed
- `src/letters/` has the cover letter template and the AI paragraph
- `src/account/` has GitHub sign-in, sessions and encryption
- `evals/` has the labeled jobs and the thresholds

GitHub Actions runs lint, typecheck, tests and `npm run eval -- --check` on every push, collects jobs every day at 03:17 UTC, and applies new database migrations when `drizzle/` changes. A source that fails marks the run red, and jobs from the other sources are still saved.

## Run it locally

Requires Node.js 24.

```sh
npm ci
npm run collect   # fills a local database in .data/pglite
npm run dev       # http://localhost:3000
```

Without `DATABASE_URL` the app uses PGlite, an in-process Postgres stored in `.data/`, so no database server is needed. `npm test` runs the tests on saved responses from every source, without the network. `npm run lint` and `npm run typecheck` do what they say.

Sign-in stays off until three variables are set: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` from a GitHub OAuth App, and `RESUME_KEY`, 32 random bytes in base64 (`openssl rand -base64 32`). The callback URL is `<site>/auth/github/callback`, so local development needs a second OAuth App pointing at `http://localhost:3000/auth/github/callback`. If `RESUME_KEY` changes, resumes saved with the old key can no longer be read.

## License

No license yet: all rights reserved. Job listings belong to their boards and employers.
