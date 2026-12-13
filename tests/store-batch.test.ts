import type { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { type Database, openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { listJobs, saveJobs } from "@/jobs/store";
import { listJobSkills, updateJobSkills } from "@/skills/store";

// A server database is far away: every query costs ~0.1 s, so a collection must not
// send a query per job. These tests count the queries sent to the database.

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://himalayas.app/one",
  title: "Developer",
  company: "Acme",
  description: "React and TypeScript",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2026-12-20T00:00:00Z"),
};

function many(count: number): Job[] {
  return Array.from({ length: count }, (_, i) => ({
    ...job,
    externalId: `job-${i}`,
    title: `Developer ${i}`,
  }));
}

/** Counts queries sent through the client, inside transactions too. */
function countQueries(db: Database): () => number {
  const client = (db as unknown as { $client: PGlite }).$client;
  let count = 0;
  const query = client.query.bind(client);
  client.query = ((...args: Parameters<PGlite["query"]>) => {
    count++;
    return query(...args);
  }) as PGlite["query"];
  const transaction = client.transaction.bind(client);
  client.transaction = ((callback: Parameters<PGlite["transaction"]>[0]) =>
    transaction((tx) => {
      const txQuery = tx.query.bind(tx);
      tx.query = ((...args: Parameters<typeof tx.query>) => {
        count++;
        return txQuery(...args);
      }) as typeof tx.query;
      return callback(tx);
    })) as PGlite["transaction"];
  return () => count;
}

test("saving many jobs sends a few queries, not one per job", async () => {
  const db = await openDatabase();
  await saveJobs(db, [{ ...job, source: "hn", externalId: "hn-1", company: "Other" }]);
  const queries = countQueries(db);

  await saveJobs(db, many(600));

  expect(await listJobs(db)).toHaveLength(601);
  expect(queries()).toBeLessThanOrEqual(10);
});

test("finding skills of many jobs sends a few queries, not one per job", async () => {
  const db = await openDatabase();
  await saveJobs(db, many(600));
  const queries = countQueries(db);

  await updateJobSkills(db);

  const found = await listJobSkills(db);
  expect(found).toHaveLength(600);
  expect(found.every((entry) => entry.skills.length === 2)).toBe(true);
  expect(queries()).toBeLessThanOrEqual(12);
});

test("the same job twice in one save keeps the later copy", async () => {
  const db = await openDatabase();

  await saveJobs(db, [job, { ...job, title: "Senior Developer" }]);

  expect(await listJobs(db)).toEqual([{ ...job, title: "Senior Developer" }]);
});

test("a job already saved from another source is skipped, case ignored", async () => {
  const db = await openDatabase();
  await saveJobs(db, [{ ...job, source: "hn", externalId: "hn-1" }]);

  await saveJobs(db, [
    { ...job, title: "DEVELOPER", company: "acme" },
    { ...job, externalId: "two", title: "Designer" },
  ]);

  const saved = await listJobs(db);
  expect(saved.map((entry) => `${entry.source}:${entry.externalId}`).sort()).toEqual([
    "himalayas:two",
    "hn:hn-1",
  ]);
});

test("in one save across sources the first copy of a vacancy wins", async () => {
  const db = await openDatabase();

  await saveJobs(db, [
    { ...job, source: "wwr", externalId: "w-1" },
    { ...job, source: "hn", externalId: "hn-1" },
    { ...job, source: "wwr", externalId: "w-2", title: "Designer" },
  ]);

  const saved = await listJobs(db);
  expect(saved.map((entry) => `${entry.source}:${entry.externalId}`).sort()).toEqual([
    "wwr:w-1",
    "wwr:w-2",
  ]);
});

test("a job whose copy in another source was updated is still kept once", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job]);

  await saveJobs(db, [job, { ...job, source: "hn", externalId: "hn-1" }]);

  expect(await listJobs(db)).toHaveLength(1);
});
