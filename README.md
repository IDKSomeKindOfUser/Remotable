<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/title-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/title-light.svg">
    <img src="docs/title-light.svg" width="560" alt="Remotable">
  </picture>
</h1>

<h3 align="center"><a href="https://remotable-beta.vercel.app">Open the site</a></h3>

<p align="center">Next.js · PostgreSQL · English / <a href="README.ru.md">Русский</a> · 10 sources</p>

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

## I made it for developers outside the US and EU.

<p align="center">
  <img src="docs/remotable-en.webp" alt="Remotable: a resume turns into skills, jobs get verdicts, a cover letter gets one paragraph from the AI" width="100%">
</p>

Too many "remote" jobs turn out to be US-only once you read the whole posting, and reading fifty of them a day to find that out gets old. The site reads them first and says which ones are worth your time.

Paste your resume or drop a PDF and the site finds your skills in it. The catalog knows 142 skills and their aliases, so "React.js", "ReactJS" and "React" count as one. You can add or remove skills by hand, then pick your country.

Every job gets one of three verdicts: "You fit", "Worth a try" or "Not a fit", with the matching and missing skills next to it. Required skills count twice as much as nice-to-have ones. If a job doesn't hire in your country, it's "Not a fit", however good the skill match is. A card without "You fit" says why in one line: the country first when the job doesn't hire there, then the missing skills.

You can also:

- filter by verdict, level, minimum salary (salaries in other currencies are converted to US dollars a year), work format (remote, hybrid, office), language and job age (3, 7, 14 or 30 days)
- search by job title or company
- open a job and get a cover letter made from your own facts: the skills you share with the posting, a line about the required ones you don't have yet, your country
- see which of the skills you lack come up most often in the postings
- switch between English and Russian, and between a light and a dark theme

Each card has three buttons: Applied, Later and Hide. Later puts a job away for 7 days, Hide removes it from the feed and its counts, and Applied adds the date and keeps the job in the list. Tabs above the feed collect the marked jobs, and the list still works after a posting leaves the site. Without an account the marks live in your browser; sign in with GitHub and they sync across your devices.

When a posting names an email address or a Telegram handle, the card has a button that copies the cover letter to your clipboard and opens your email app (with the address and subject only) or the Telegram chat. The site sends nothing for you: you paste the letter and attach your resume yourself, and then it offers to mark the job as Applied.

In the job panel, Resume tips compares your resume with the posting, in your browser: which skills you mention only once or only near the end, which are in your profile but not in your resume, and which you don't have at all. Missing skills are shown as gaps, not as something you have. "Edit and download" lets you change the text, check it on an A4 preview and save it as PDF or DOCX. The file is built in your browser, and the edited text is not saved to your account.

Jobs are collected every night from Himalayas, We Work Remotely, Hacker News "Who is hiring", Remote OK, Arbeitnow, AI Dev Jobs, Level, Artificial Intelligence Jobs, a few company career pages and several public Telegram channels listed in the site footer. Each job links to its original posting. A vacancy posted on two boards is kept once, and expired ones are deleted. Telegram posts that say the vacancy is closed or whose application deadline has passed are skipped. Postings with the same company, title and level and mostly the same skills share one card: the card takes the best verdict and shows the other places, links, salaries and verdicts under it. Postings without a usable company name, or with a different level, stay apart.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/shot-hints-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/shot-hints-light.png">
    <img src="docs/shot-hints-light.png" width="46%" alt="The verdict panel with Resume tips for a made-up resume">
  </picture>
  &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/shot-editor-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/shot-editor-light.png">
    <img src="docs/shot-editor-light.png" width="46%" alt="The resume editor with editable text, an A4 preview and PDF and DOCX download buttons">
  </picture>
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/shot-feed-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/shot-feed-light.png">
    <img src="docs/shot-feed-light.png" width="46%" alt="The Remotable job feed: search, filters and job cards with verdicts, reasons and skill chips">
  </picture>
  &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/shot-marks-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/shot-marks-light.png">
    <img src="docs/shot-marks-light.png" width="46%" alt="The Applied tab with one job marked Applied and counts for Later and Hidden">
  </picture>
</p>

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

## Running it

You need Node.js 24.

```sh
npm ci
npm run collect   # fills a local database in .data/pglite
npm run dev       # http://localhost:3000
```

Without `DATABASE_URL` the app uses PGlite, an in-process Postgres stored in `.data/`, so no database server is needed. `npm test` runs the tests on saved responses from every source, without the network. `npm run lint` and `npm run typecheck` do what they say.

Sign-in stays off until three variables are set: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` from a GitHub OAuth App, and `RESUME_KEY`, 32 random bytes in base64 (`openssl rand -base64 32`). The callback URL is `<site>/auth/github/callback`, so local development needs a second OAuth App pointing at `http://localhost:3000/auth/github/callback`. If `RESUME_KEY` changes, resumes saved with the old key can no longer be read.

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

## What's inside

Next.js and TypeScript, PostgreSQL with Drizzle, Zod for validation, Vitest and Biome. PDF and DOCX files are built in the browser with `@react-pdf/renderer` and `docx`, loaded only when you press download. The site runs on Vercel with a Neon database.

- `src/sources/` has one parser per job board
- `src/skills/` has the skill catalog, the resume reader and the model calls
- `src/jobs/` has the verdict, salaries, the feed and the grouping of duplicate postings
- `src/letters/` has the cover letter template, the AI paragraph and the direct send contacts
- `src/account/` has GitHub sign-in, sessions and encryption
- `src/marks/` has the Applied, Later and Hide marks, their browser storage and the sync with an account
- `src/resume/` has the resume tips, the editor's text parsing and the PDF and DOCX export
- `evals/` has the labeled jobs and the thresholds

GitHub Actions runs lint, typecheck, tests, `npm run eval -- --check` and the build on pushes to `main` and on pull requests, collects jobs every day at 03:17 UTC, and applies new database migrations when `drizzle/` changes. A source that fails marks the run red, and jobs from the other sources are still saved.

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

## The AI part

A language model does two things here. Both use the free `nvidia/nemotron-3.5-super-vl:free` through [Kilo Gateway](https://kilo.ai).

The first is reading jobs. During the nightly collection it reads new postings and lists the skills they ask for, marking which ones are required. It handles up to 150 jobs a run, newest first. Its answer replaces the rule-based skills. If the model is down, answers with garbage or hits the rate limit, the rules stay in place and the collection goes on.

The second is the cover letter. If you're signed in, "Improve with AI" adds one paragraph of two or three sentences after the opening. The rest of the letter is still the template built from your facts. Russian postings keep the template only. Before you press the button, the panel says that your matched skills, "About you", country and this posting go to Kilo, an external service that may store them.

- The model is told to use only what is in your profile and in the posting. A reply that invents a skill, a number or a country is thrown away.
- It works once per opened letter, 5 times an hour per person and 200 times a day for the whole site.
- If the model doesn't answer, you keep the template letter and nothing breaks.

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

## Your data

You don't need an account. Your skills are kept in a cookie, the filters in the page address, and your marks in browser storage; a small cookie tells the server which hidden and postponed cards to leave out of the feed. Without an account, a resume is read in your browser and never sent to the server. A resume you add for Resume tips stays in the tab and is gone when you close it.

Signing in with GitHub keeps your skills, resume and letter details on any device, and syncs your marks with your account. The resume and the letter details are encrypted with AES-256-GCM before they reach the database. "Delete my data" in the skills dialog removes the account, the sessions, the marks and everything saved, in one go.

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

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

`npm run eval:llm -- --provider kilo --model nvidia/nemotron-3.5-super-vl:free` runs the same metrics with the model. On its own the model is worse than the rules at countries (76.5% against 94.1%) but better at skills precision (97.3%) and at telling required skills from nice-to-have ones (95.8% against 74.7%). That's why it only reads skills, and countries, salary and level still come from the rules. With this split the verdict matched the labeled answer in all 34 tuning jobs and all 16 held-out ones.

<p align="center"><img src="docs/divider.svg" width="100%" alt=""></p>

## License

No license yet: all rights reserved. Job listings belong to their boards and employers.
