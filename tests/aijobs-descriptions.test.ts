import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { collectAll } from "@/collect";
import { type Database, openDatabase } from "@/db/client";
import { jobModelSkills, jobs, skills as skillsTable } from "@/db/schema";
import type { Job } from "@/jobs/job";
import { listJobs, saveJobs } from "@/jobs/store";
import { listJobSkills } from "@/skills/store";
import { updateDescriptions } from "@/sources/artificialintelligencejobs-descriptions";

const page = readFileSync(
  new URL("fixtures/artificialintelligencejobs-page.html", import.meta.url),
  "utf8",
);

const now = new Date("2026-12-10T00:00:00Z");

function job(id: string, changes: Partial<Job> = {}): Job {
  return {
    source: "aijobs",
    externalId: id,
    url: `https://artificialintelligencejobs.co/jobs/${id}`,
    title: `Backend Engineer ${id}`,
    company: "Acme",
    description: "",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
    ...changes,
  };
}

/** Jobs named by their day, so a bigger number is a newer job. */
const dated = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    job(`j${i + 1}`, { publishedAt: new Date(Date.UTC(2026, 11, i + 1)) }),
  );

function fetcher(answer: (url: string) => string = () => page) {
  const asked: string[] = [];
  const fetchText = async (url: string) => {
    asked.push(url.split("/").at(-1) as string);
    return answer(url);
  };
  return { asked, fetchText };
}

async function descriptions(db: Database): Promise<Record<string, string>> {
  return Object.fromEntries((await listJobs(db)).map((j) => [j.externalId, j.description]));
}

test("the description is read from the JobPosting data of the vacancy page as plain text", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a")]);

  await updateDescriptions(db, fetcher().fetchText);

  const text = (await descriptions(db)).a;
  expect(text).toContain("We build APIs with Python and PostgreSQL.");
  expect(text).toContain("Requirements: Docker.");
  expect(text).not.toContain("<");
});

test("only aijobs jobs of the source site without a description are asked, newest first, up to the limit", async () => {
  const db = await openDatabase();
  await saveJobs(db, [
    ...dated(3),
    job("done", { description: "Kept", publishedAt: new Date("2026-12-20T00:00:00Z") }),
    job("other", { source: "wwr", publishedAt: new Date("2026-12-21T00:00:00Z") }),
    job("foreign", {
      url: "https://example.com/jobs/foreign",
      publishedAt: new Date("2026-12-22T00:00:00Z"),
    }),
  ]);
  const { asked, fetchText } = fetcher();

  await updateDescriptions(db, fetchText, { limit: 2 });

  expect(asked).toEqual(["j3", "j2"]);
  expect(await descriptions(db)).toMatchObject({ j1: "", done: "Kept", other: "", foreign: "" });
});

test("a broken page is skipped, the job stays for the next run and the others are filled", async () => {
  const db = await openDatabase();
  await saveJobs(db, dated(4));
  const answers: Record<string, () => string> = {
    j4: () => {
      throw new Error("503");
    },
    j3: () => "<html>no data</html>",
    j2: () => '<script type="application/ld+json">{broken</script>',
  };
  const log: string[] = [];

  await updateDescriptions(
    db,
    fetcher((url) => answers[url.split("/").at(-1) as string]?.() ?? page).fetchText,
    {
      log: (line) => log.push(line),
    },
  );

  const found = await descriptions(db);
  expect([found.j4, found.j3, found.j2]).toEqual(["", "", ""]);
  expect(found.j1).toContain("Docker");
  expect(log).toEqual(["aijobs descriptions: filled 1 of 4"]);
});

test("five failures in a row stop the step", async () => {
  const db = await openDatabase();
  await saveJobs(db, dated(8));
  const { asked, fetchText } = fetcher(() => {
    throw new Error("429");
  });
  const log: string[] = [];

  await updateDescriptions(db, fetchText, { log: (line) => log.push(line) });

  expect(asked).toHaveLength(5);
  expect(log).toEqual(["aijobs descriptions: filled 0 of 5, stopped: 5 failures in a row (429)"]);
});

test("a stored model answer is dropped when the description arrives", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a"), job("b", { description: "Kept" })]);
  const rows = await db.select({ id: jobs.id }).from(jobs);
  await db.insert(jobModelSkills).values(rows.map((row) => ({ jobId: row.id, skills: [] })));

  await updateDescriptions(db, fetcher().fetchText);

  const left = await db
    .select({ externalId: jobs.externalId })
    .from(jobModelSkills)
    .innerJoin(jobs, eq(jobs.id, jobModelSkills.jobId));
  expect(left).toEqual([{ externalId: "b" }]);
});

test("the next collect keeps the description although the feed has none", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a")]);
  await updateDescriptions(db, fetcher().fetchText);

  await saveJobs(db, [job("a", { title: "New title" })]);

  const [saved] = await listJobs(db);
  expect(saved?.title).toBe("New title");
  expect(saved?.description).toContain("Docker");
});

test("collect fills descriptions before skills are read", async () => {
  const db = await openDatabase();

  await collectAll(db, { aijobs: async () => [job("a")] }, fetcher().fetchText, now);

  const [found] = await listJobSkills(db);
  expect(found?.skills.map((skill) => skill.name)).toContain("Docker");
  expect(await db.select().from(skillsTable)).not.toHaveLength(0);
});

test("the model is not asked about a job without a description", async () => {
  const db = await openDatabase();
  let asked = 0;
  const modelFetch = (async () => {
    asked += 1;
    return new Response("{}");
  }) as typeof fetch;

  await collectAll(db, { aijobs: async () => [job("a")] }, async () => "", now, undefined, {
    fetch: modelFetch,
    pauseMs: 0,
  });

  expect(asked).toBe(0);
});

test("JobPosting inside @graph, as the live site serves it, is found", async () => {
  const graph = readFileSync(
    new URL("fixtures/artificialintelligencejobs-page-graph.html", import.meta.url),
    "utf8",
  );
  const db = await openDatabase();
  await saveJobs(db, [job("a")]);

  await updateDescriptions(db, fetcher(() => graph).fetchText);

  expect((await descriptions(db)).a).toContain("Requirements: Docker.");
});

test("removed vacancy pages do not stop the step", async () => {
  const db = await openDatabase();
  await saveJobs(db, dated(8));
  const { asked, fetchText } = fetcher((url) => {
    if (url.endsWith("j1")) return page;
    throw new Error(`${url.endsWith("j2") ? 410 : 404} from ${url}`);
  });
  const log: string[] = [];

  await updateDescriptions(db, fetchText, { log: (line) => log.push(line) });

  expect(asked).toHaveLength(8);
  expect(log).toEqual(["aijobs descriptions: filled 1 of 8"]);
});
