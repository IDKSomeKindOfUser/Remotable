import { expect, test, vi } from "vitest";
import { collectAll } from "@/collect";
import { type Database, openDatabase } from "@/db/client";
import { jobModelSkills, jobs } from "@/db/schema";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";
import { updateModelSkills } from "@/skills/model";
import { listJobSkills, updateJobSkills } from "@/skills/store";

const now = new Date("2026-12-10T00:00:00Z");
const noNetwork = async () => "";

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://example.com/one",
  title: "Python Developer",
  company: "Acme",
  description: "Requirements:\n * Django",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};
const newer: Job = {
  ...job,
  externalId: "two",
  title: "React Developer",
  description: "Docker",
  publishedAt: new Date("2026-12-05T00:00:00Z"),
};

const byRules = [
  { name: "Python", required: true },
  { name: "Django", required: true },
];
const byModel = [
  { name: "Python", required: true },
  { name: "Docker", required: false },
];

const content = JSON.stringify({
  skills: byModel,
  salary: null,
  level: [],
  location: { kind: "unknown", countries: [], regions: [] },
});

const answer = (text = content) =>
  new Response(JSON.stringify({ choices: [{ message: { content: text } }] }));

const fake = (respond: (url: string, init: RequestInit) => Response | Promise<Response>) =>
  vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
    respond(String(url), init as RequestInit),
  );

const bodyOf = (init: RequestInit | undefined) => JSON.parse(String(init?.body));
const firstCall = (fetch: ReturnType<typeof fake>) => {
  const call = fetch.mock.calls[0];
  if (!call) throw new Error("fetch was not called");
  return call;
};

async function database(...jobs: Job[]): Promise<Database> {
  const db = await openDatabase();
  await saveJobs(db, jobs);
  return db;
}

async function skillsOf(db: Database, externalId: string) {
  return (await listJobSkills(db)).find((row) => row.externalId === externalId)?.skills;
}

async function run(db: Database, fetch: typeof globalThis.fetch, options = {}) {
  await updateModelSkills(db, { fetch, pauseMs: 0, ...options });
  await updateJobSkills(db);
}

test("the model's skills replace the rules", async () => {
  const db = await database(job);
  const fetch = fake(() => answer());

  await run(db, fetch);

  expect(await skillsOf(db, "one")).toEqual(byModel);
  const [url, init] = firstCall(fetch);
  expect(String(url)).toBe("https://api.kilo.ai/api/gateway/chat/completions");
  expect(init?.method).toBe("POST");
  expect(init?.signal).toBeInstanceOf(AbortSignal);
  expect(bodyOf(init).model).toBe("nvidia/nemotron-3.5-super-vl:free");
  expect(bodyOf(init).temperature).toBe(0);
  expect(bodyOf(init).messages[1].content).toContain("Django");
});

test("a job is asked about only once and keeps the answer", async () => {
  const db = await database(job);
  const fetch = fake(() => answer());
  await run(db, fetch);

  await saveJobs(db, [job]);
  await run(db, fetch);

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await skillsOf(db, "one")).toEqual(byModel);
});

test("an empty skill list from the model is an answer too", async () => {
  const db = await database(job);
  const empty = JSON.stringify({ ...JSON.parse(content), skills: [] });
  const fetch = fake(() => answer(empty));

  await run(db, fetch);
  await run(db, fetch);

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await skillsOf(db, "one")).toEqual([]);
});

test("the newest jobs go first and the limit stops the run", async () => {
  const db = await database(job, newer);
  const fetch = fake(() => answer());

  await run(db, fetch, { limit: 1 });

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(bodyOf(firstCall(fetch)[1]).messages[1].content).toContain("React Developer");
  expect(await skillsOf(db, "two")).toEqual(byModel);
  expect(await skillsOf(db, "one")).toEqual(byRules);
});

test("nothing is asked when the time budget is spent", async () => {
  const db = await database(job);
  const fetch = fake(() => answer());

  await run(db, fetch, { budgetMs: 0 });

  expect(fetch).not.toHaveBeenCalled();
  expect(await skillsOf(db, "one")).toEqual(byRules);
});

test("a broken reply leaves the rules and is asked again next time", async () => {
  const db = await database(job, newer);
  const fetch = fake(() => answer("sorry, no JSON"));

  await run(db, fetch);
  await run(db, fetch);

  expect(fetch).toHaveBeenCalledTimes(4);
  expect(await skillsOf(db, "one")).toEqual(byRules);
});

test("429 ends the model step at once", async () => {
  const db = await database(job, newer);
  const fetch = fake(() => new Response("rate limited", { status: 429 }));
  const lines: string[] = [];

  await run(db, fetch, { log: (line: string) => lines.push(line) });

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await skillsOf(db, "one")).toEqual(byRules);
  expect(lines.join("\n")).toContain("429");
});

test.each([
  ["a server error", () => new Response("down", { status: 503 })],
  [
    "a network error",
    () => {
      throw new TypeError("fetch failed");
    },
  ],
])("%s three times in a row ends the model step", async (_, respond) => {
  const jobs = ["a", "b", "c", "d", "e"].map((id) => ({ ...job, externalId: id, title: id }));
  const db = await database(...jobs);
  const fetch = fake(respond);

  await run(db, fetch);

  expect(fetch).toHaveBeenCalledTimes(3);
});

test("a success between failures resets the count", async () => {
  const jobs = ["a", "b", "c", "d", "e"].map((id) => ({ ...job, externalId: id, title: id }));
  const db = await database(...jobs);
  let calls = 0;
  const fetch = fake(() => {
    calls += 1;
    return calls === 3 ? answer() : new Response("down", { status: 500 });
  });

  await run(db, fetch);

  expect(fetch).toHaveBeenCalledTimes(5);
});

test("a request that hangs is cut off by the timeout", async () => {
  const db = await database(job);
  const fetch = fake(
    (_, init) =>
      new Promise<Response>((_, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );

  await run(db, fetch, { timeoutMs: 20 });

  expect(await skillsOf(db, "one")).toEqual(byRules);
});

test("400 is retried once without JSON mode", async () => {
  const db = await database(job);
  const fetch = fake((_, init) =>
    bodyOf(init).response_format ? new Response("no JSON mode", { status: 400 }) : answer(),
  );

  await run(db, fetch);

  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await skillsOf(db, "one")).toEqual(byModel);
});

test("collecting asks the model and keeps its skills on later runs without it", async () => {
  const db = await openDatabase();
  const sources = { himalayas: async () => [job] };
  const fetch = fake(() => answer());

  await collectAll(db, sources, noNetwork, now, () => {}, { fetch, pauseMs: 0 });
  await collectAll(db, sources, noNetwork, now);

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await skillsOf(db, "one")).toEqual(byModel);
});

test("an expired job leaves together with its model answer", async () => {
  const db = await database(job);
  await run(
    db,
    fake(() => answer()),
  );

  await collectAll(db, {}, noNetwork, new Date("2027-02-01T00:00:00Z"));

  expect(await listJobSkills(db)).toEqual([]);
});

test("collecting survives a model that is down", async () => {
  const db = await openDatabase();
  const fetch = fake(() => {
    throw new TypeError("fetch failed");
  });

  const report = await collectAll(db, { himalayas: async () => [job] }, noNetwork, now, () => {}, {
    fetch,
    pauseMs: 0,
  });

  expect(report).toEqual([{ source: "himalayas", found: 1 }]);
  expect(await skillsOf(db, "one")).toEqual(byRules);
});

test("a stored skill that left the catalog is skipped", async () => {
  const db = await database(job);
  const [row] = await db.select({ id: jobs.id }).from(jobs);
  if (!row) throw new Error("no job row");
  await db.insert(jobModelSkills).values({
    jobId: row.id,
    skills: [
      { name: "Gone From Catalog", required: true },
      { name: "Docker", required: false },
    ],
  });

  await updateJobSkills(db);

  expect(await skillsOf(db, "one")).toEqual([{ name: "Docker", required: false }]);
});
