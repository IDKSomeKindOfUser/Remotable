import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { syncMarksForSession } from "@/account/marks";
import { deleteAccountForSession, upsertGithubUser } from "@/account/profile";
import { createSession } from "@/account/session";
import { closeDatabase, openDatabase } from "@/db/client";
import { jobMarks, jobs } from "@/db/schema";
import type { Mark } from "@/marks/marks";
import type { MarkOp } from "@/marks/merge";

const now = new Date("2026-12-30T12:00:00.789Z");
const time = now.getTime();
const mark: Mark = {
  keys: ["wwr:1"],
  kind: "applied",
  at: time - 123,
  title: "Engineer",
  company: "Example",
  url: "https://example.org/job",
};
const save = { keys: mark.keys, time: time - 11, mark };
const saved = { ...mark, changed: save.time };
const clear = { keys: mark.keys, time, mark: null };

let db: Awaited<ReturnType<typeof openDatabase>>;
let alice: string;
let bob: string;
let owner: string;
let other: string;

beforeEach(async () => {
  db = await openDatabase();
  const a = await upsertGithubUser(db, { id: 101, login: "alice" });
  const b = await upsertGithubUser(db, { id: 102, login: "bob" });
  owner = String(a);
  other = String(b);
  alice = (await createSession(db, a, now)).token;
  bob = (await createSession(db, b, now)).token;
});

afterEach(async () => {
  vi.useRealTimers();
  await closeDatabase(db);
});

function sync(ops: MarkOp[] = []) {
  return syncMarksForSession(db, alice, owner, ops, now);
}

it.each([
  "phone first",
  "laptop first",
])("keeps the newer removal with %s and on retry", async (order) => {
  const laptop = (await createSession(db, Number(owner), now)).token;
  const phoneWrite = () => sync([save]);
  const laptopWrite = () => syncMarksForSession(db, laptop, owner, [clear], now);
  if (order === "phone first") {
    expect(await phoneWrite()).toEqual([saved]);
    expect(await laptopWrite()).toEqual([]);
  } else {
    expect(await laptopWrite()).toEqual([]);
    expect(await phoneWrite()).toEqual([]);
  }
  expect(await phoneWrite()).toEqual([]);
  expect(await sync()).toEqual([]);
  expect(await db.select().from(jobMarks)).toEqual([
    {
      userId: Number(owner),
      jobKey: mark.keys[0],
      keys: mark.keys,
      kind: "removed",
      markedAt: now,
      changedAt: now,
      title: "",
      company: "",
      url: "",
    },
  ]);
});

it("persists the joined card under its new first key with millisecond precision", async () => {
  await sync([save]);
  const keys = ["hn:2", "wwr:1"];
  const joined = { ...mark, keys, kind: "hidden" as const, at: time - 42 };
  expect(await sync([{ keys, time, mark: joined }])).toEqual([{ ...joined, changed: time }]);
  expect(await sync()).toEqual([{ ...joined, changed: time }]);
  expect(await db.select().from(jobMarks)).toEqual([
    {
      userId: Number(owner),
      jobKey: "hn:2",
      keys,
      kind: "hidden",
      markedAt: new Date(joined.at),
      changedAt: now,
      title: mark.title,
      company: mark.company,
      url: mark.url,
    },
  ]);
});

it("isolates users even on the same job and refuses a mismatched owner", async () => {
  await sync([save]);
  const asBob = (ops: MarkOp[]) => syncMarksForSession(db, bob, other, ops, now);
  expect(await asBob([])).toEqual([]);
  const hidden = { ...mark, kind: "hidden" as const };
  expect(await asBob([{ ...save, mark: hidden }])).toEqual([{ ...hidden, changed: save.time }]);
  const before = await db.select().from(jobMarks).orderBy(jobMarks.userId);
  for (const ops of [[], [clear]]) {
    expect(await syncMarksForSession(db, bob, owner, ops, now)).toBeNull();
    expect(await syncMarksForSession(db, alice, other, ops, now)).toBeNull();
  }
  expect(await db.select().from(jobMarks).orderBy(jobMarks.userId)).toEqual(before);
  expect(await sync()).toEqual([saved]);
});

it("refuses a missing, unknown or expired session without changing marks", async () => {
  await sync([save]);
  const before = await db.select().from(jobMarks);
  const expired = await createSession(db, Number(owner), new Date(time - 30 * 86_400_000));
  for (const token of [undefined, "unknown", expired.token]) {
    expect(await syncMarksForSession(db, token, owner, [clear], now)).toBeNull();
  }
  expect(await db.select().from(jobMarks)).toEqual(before);
});

it("keeps the snapshot through job deletion and re-collection", async () => {
  const job = {
    source: "wwr" as const,
    externalId: "1",
    title: mark.title,
    company: mark.company,
    url: mark.url,
    description: "Remote",
    locationKind: "worldwide" as const,
    countries: [],
    seniority: [],
    publishedAt: now,
    expiresAt: new Date(time + 86_400_000),
  };
  await db.insert(jobs).values(job);
  await sync([save]);
  await db.delete(jobs).where(eq(jobs.externalId, job.externalId));
  expect(await sync()).toEqual([saved]);
  await db.insert(jobs).values({ ...job, title: "New title" });
  expect(await sync()).toEqual([saved]);
});

it("deleting an account cascades to its live marks and tombstones only", async () => {
  await sync([save, { ...clear, keys: ["wwr:2"] }]);
  await syncMarksForSession(db, bob, other, [save], now);
  expect(await db.select().from(jobMarks)).toHaveLength(3);
  vi.setSystemTime(now);
  expect(await deleteAccountForSession(db, alice)).toBe(true);
  expect(
    await db
      .select()
      .from(jobMarks)
      .where(eq(jobMarks.userId, Number(owner))),
  ).toEqual([]);
  expect(await syncMarksForSession(db, bob, other, [], now)).toEqual([saved]);
});

it("rolls back earlier writes when the second row change fails", async () => {
  await sync([save]);
  const before = await db.select().from(jobMarks);
  await db.execute(sql`create sequence mark_writes`);
  await db.execute(sql`
    create function fail_second_write() returns trigger language plpgsql as $$
    begin
      if nextval('mark_writes') = 2 then
        raise exception 'second mark write failed';
      end if;
      if TG_OP = 'DELETE' then return OLD; end if;
      return NEW;
    end
    $$`);
  await db.execute(sql`
    create trigger fail_second_write before insert or update or delete on job_marks
    for each row execute function fail_second_write()`);
  const keys = ["wwr:2"];
  await expect(sync([clear, { keys, time, mark: { ...mark, keys } }])).rejects.toThrow();
  expect((await db.execute(sql`select last_value::int as count from mark_writes`)).rows).toEqual([
    { count: 2 },
  ]);
  expect(await db.select().from(jobMarks)).toEqual(before);
});
