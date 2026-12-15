# Evals

`jobs.json` holds 50 real job postings collected on 15.12.2026, five from each of the ten sources. Each one comes with the answer a person gave after reading the whole posting. The program's parser is scored against these answers, and so is any model that might replace parts of it.

## What is in a record

- `input`: what the program sees: title, company, description and the source's own location, salary and level fields (`meta`).
- `raw`: the item exactly as the source returned it, so the adapter's `toJob` can run on it without network.
- `expected`: the answer. Skills (`required`, `preferred`, and `outsideCatalog` for real skills the catalog does not know), salary, level, location and `usOnly`.
- `part`: `work` (34) is for tuning, `holdout` (16) is only for the final score. Every third posting after sorting by source is in the holdout.
- `notes`: why a disputed answer is what it is.

E-mail addresses and personal handles are replaced with `[email]` and `[handle]` in both `input` and `raw`.

## Labeling rules

The answer comes from the text of the posting, not from what the program returns. Where the text and the source's fields disagree, these rules decide.

Location

- A restriction in the text beats the source's region. "Anywhere in the World" on WWR with "employees can live anywhere in the U.S." in the body is `countries: ["US"]`, `usOnly: true`.
- An explicit country list beats a region name. A job titled "APAC" whose source lists five countries gets those five countries and no region.
- The company's headquarters is not a residence rule.
- An office or hybrid job in a city counts as that city's country. In the US it is also `usOnly`.
- Regions are expanded with the table in `src/jobs/places.ts`. APAC and Asia include Kyrgyzstan, EMEA does not. This matches the program on purpose.
- `unknown` means the posting does not say where you can work from. For a candidate in Kyrgyzstan that is "unclear", not "yes".

Level

- The job title beats the source's level label. The text is used only when the title says nothing.
- Levels are Junior, Mid, Senior, Staff, Principal, Lead. "Senior Staff" is Staff, "Mid-level" is Mid, "MIDDLE+" is Mid, a working student is Junior.

Skills

- Only what the role itself needs. Other open roles listed on the same page, the company's general stack and its customers' products are not skills.
- `required` is what the posting asks for, `preferred` is "nice to have", "desired", "bonus". If the required list has no technologies at all, the desired ones are still `preferred`.

Salary

- A single on-target-earnings range counts as the salary.
- Several ranges (by level or location) become one: the lowest minimum and the highest maximum.
- The text beats a broken source field.

## Scoring

The eval compares the program with `expected`. Skills are scored by precision and recall on names, plus how often the `required` flag is right. Salary and level must match exactly. Location is scored on the expanded country set and on one question: can someone in Kyrgyzstan apply (yes, no, unclear). The verdict from `judgeJob` is checked for a JS/TS and a Python profile in Kyrgyzstan, with a separate count of jobs the program shows as a match where Kyrgyzstan is in fact excluded.
