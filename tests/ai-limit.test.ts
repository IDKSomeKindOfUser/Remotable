import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccountForSession, upsertGithubUser } from "@/account/profile";
import { createSession } from "@/account/session";
import { improveLetterAction } from "@/app/actions";
import { openDatabase } from "@/db/client";
import { aiRequests } from "@/db/schema";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";
import { AI_LIMITS, takeAiRequest } from "@/letters/ai-limit";

const key = randomBytes(32);
const current: { db?: Awaited<ReturnType<typeof openDatabase>>; token?: string } = {};

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: current.token }), delete: () => {} }),
}));
vi.mock("@/account/settings", () => ({ accountSettings: () => ({ key }) }));
vi.mock("@/db/client", async (original) => ({
  ...(await original<typeof import("@/db/client")>()),
  sharedDatabase: async () => current.db,
}));

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://himalayas.app/one",
  title: "Frontend Developer",
  company: "Acme",
  description: "We build dashboards for clinics.",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2099-01-01T00:00:00Z"),
};

const request = {
  source: "himalayas",
  externalId: "one",
  skills: ["React"],
  about: "",
  country: "KG",
};

const HOUR = 60 * 60 * 1000;

let db: Awaited<ReturnType<typeof openDatabase>>;
let aliceId: number;
let bobId: number;
let alice: string;
let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(async () => {
  db = await openDatabase();
  aliceId = await upsertGithubUser(db, { id: 101, login: "alice" });
  bobId = await upsertGithubUser(db, { id: 202, login: "bob" });
  alice = (await createSession(db, aliceId)).token;
  await saveJobs(db, [job]);
  fetchFn = vi.fn<typeof fetch>(
    async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: "React fits your dashboards." } }] }),
      ),
  );
  vi.stubGlobal("fetch", fetchFn);
  current.db = db;
  current.token = alice;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the AI paragraph button", () => {
  it("is not available without signing in and never calls the AI", async () => {
    current.token = undefined;
    expect(await improveLetterAction(request)).toBeNull();

    current.token = "made-up";
    expect(await improveLetterAction(request)).toBeNull();

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("works for a signed-in user", async () => {
    expect(await improveLetterAction(request)).toBe("React fits your dashboards.");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("stops after the hourly limit without calling the AI", async () => {
    for (let i = 0; i < AI_LIMITS.perUserHour; i++) await improveLetterAction(request);
    expect(fetchFn).toHaveBeenCalledTimes(AI_LIMITS.perUserHour);

    expect(await improveLetterAction(request)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(AI_LIMITS.perUserHour);
  });
});

describe("AI request limits", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const at = (msAgo: number) => new Date(now.getTime() - msAgo);
  const fill = (userId: number, count: number, createdAt: Date) =>
    db.insert(aiRequests).values(Array.from({ length: count }, () => ({ userId, createdAt })));

  it("allows 5 requests an hour per user and counts each one", async () => {
    expect(AI_LIMITS.perUserHour).toBe(5);
    for (let i = 0; i < 5; i++) expect(await takeAiRequest(db, aliceId, now)).toBe(true);
    expect(await takeAiRequest(db, aliceId, now)).toBe(false);
    expect(await db.select().from(aiRequests)).toHaveLength(5);
  });

  it("does not let one user use up another user's hour", async () => {
    await fill(aliceId, 5, at(10 * 60 * 1000));
    expect(await takeAiRequest(db, aliceId, now)).toBe(false);
    expect(await takeAiRequest(db, bobId, now)).toBe(true);
  });

  it("forgets requests older than an hour for the user limit", async () => {
    await fill(aliceId, 5, at(HOUR + 1000));
    expect(await takeAiRequest(db, aliceId, now)).toBe(true);
  });

  it("stops everyone after 200 requests a day on the whole site", async () => {
    expect(AI_LIMITS.siteDay).toBe(200);
    await fill(bobId, 200, at(5 * HOUR));
    expect(await takeAiRequest(db, aliceId, now)).toBe(false);
  });

  it("forgets requests older than a day", async () => {
    await fill(bobId, 200, at(25 * HOUR));
    expect(await takeAiRequest(db, aliceId, now)).toBe(true);
    expect(await db.select().from(aiRequests)).toHaveLength(1);
  });

  it("deletes a user's requests with the account", async () => {
    await fill(aliceId, 3, at(10 * 60 * 1000));
    await fill(bobId, 2, at(10 * 60 * 1000));
    await deleteAccountForSession(db, alice);
    const left = await db.select().from(aiRequests);
    expect(left.map((row) => row.userId)).toEqual([bobId, bobId]);
  });
});
