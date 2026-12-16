import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { collectAll } from "@/collect";
import { type Database, openDatabase } from "@/db/client";
import { cachedFeedJobs, markCollected } from "@/jobs/feed-cache";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";

const HOUR = 60 * 60 * 1000;
const start = Date.parse("2026-12-10T00:00:00Z");

function job(id: string): Job {
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: `Developer ${id}`,
    company: "Acme",
    description: "React",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  };
}

const ids = async (db: Database, now: number) =>
  (await cachedFeedJobs(db, now)).map((item) => item.externalId).sort();

async function filled(): Promise<Database> {
  const db = await openDatabase();
  await saveJobs(db, [job("a")]);
  return db;
}

test("the jobs are read once and then served from memory", async () => {
  const db = await filled();
  const first = await cachedFeedJobs(db, start);
  await saveJobs(db, [job("b")]);

  expect(await cachedFeedJobs(db, start + 1000)).toBe(first);
  expect(first.map((item) => item.externalId)).toEqual(["a"]);
});

test("a finished collect drops the cache", async () => {
  const db = await filled();
  expect(await ids(db, start)).toEqual(["a"]);
  await saveJobs(db, [job("b")]);

  await markCollected(db, new Date(start + 1000));
  expect(await ids(db, start + 2000)).toEqual(["a", "b"]);

  await saveJobs(db, [job("c")]);
  expect(await ids(db, start + 3000)).toEqual(["a", "b"]);
  await markCollected(db, new Date(start + 4000));
  expect(await ids(db, start + 5000)).toEqual(["a", "b", "c"]);
});

test("the cache is read again after an hour, in case a collect died before its mark", async () => {
  const db = await filled();
  await ids(db, start);
  await saveJobs(db, [job("b")]);

  expect(await ids(db, start + HOUR - 1)).toEqual(["a"]);
  expect(await ids(db, start + HOUR)).toEqual(["a", "b"]);
});

test("collectAll marks its end", async () => {
  const db = await filled();
  await ids(db, start);

  await collectAll(db, { himalayas: async () => [job("b")] }, async () => "", new Date(start));

  expect(await ids(db, start + 1000)).toEqual(["a", "b"]);
});

test("a site deployed before the table exists reads the jobs every time", async () => {
  const db = await filled();
  await db.execute(sql`drop table collect_stamp`);

  expect(await ids(db, start)).toEqual(["a"]);
  await saveJobs(db, [job("b")]);
  expect(await ids(db, start + 1000)).toEqual(["a", "b"]);
});

test("a failed read is not cached", async () => {
  const db = await filled();
  await db.execute(sql`alter table jobs rename to jobs_away`);
  await expect(cachedFeedJobs(db, start)).rejects.toThrow();
  await db.execute(sql`alter table jobs_away rename to jobs`);

  expect(await ids(db, start + 1000)).toEqual(["a"]);
});
