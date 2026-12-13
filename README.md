# Remotable

Remote tech jobs from boards around the world, checked against your own stack.

I made it for developers outside the US and EU. Too many "remote" jobs turn out to be US-only once you read the whole posting, and skimming fifty of them a day to find that out gets old.

Pick your country and the skills you have. Every job gets one of three verdicts, "You fit", "Worth a try" or "Not a fit", with the matching and missing skills shown next to it. A job that does not hire in your country is always "Not a fit", however good the skill match is. No account is needed: your skills are kept in a cookie and the filters in the page address.

The site is in English and Russian, with a light and a dark theme.

## How the verdict works

1. A collector reads the job boards once a day and stores the jobs in Postgres.
2. Skills are pulled out of each title and description with a catalog of names and aliases, so "React.js", "ReactJS" and "React" count as one skill. Skills listed as required weigh more than nice-to-have ones.
3. The country rules come from the job's location: worldwide, a list of countries, or unknown.
4. The page compares your skills and country with each job and sorts the feed by skill match.

There is no language model in the loop yet. Everything above is rules and a catalog, so the same job always gets the same verdict.

You can also paste your resume or drop a PDF to fill in your skills. It is read in the browser and never sent to the server.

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

Without `DATABASE_URL` the app uses PGlite, an in-process Postgres stored in `.data/`, so no database server is needed. With `DATABASE_URL` set, both the collector and the site use that server. Only the collector creates or changes tables.

```sh
npm test          # Vitest, on saved responses from every source, no network
npm run lint      # Biome
npm run typecheck
```

## Automation

- `.github/workflows/ci.yml` runs lint, typecheck and tests on every push to `main` and on pull requests.
- `.github/workflows/collect.yml` collects jobs every day at 03:17 UTC and on demand. It needs the `DATABASE_URL` repository secret. A source that fails is listed in the run log and marks the run red; jobs from the other sources are still saved.

## License

No license yet: all rights reserved. Job listings belong to their boards and employers.
