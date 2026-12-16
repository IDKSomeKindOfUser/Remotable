import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { profileForSession, saveProfileForSession, upsertGithubUser } from "@/account/profile";
import { createSession } from "@/account/session";
import { jobDescriptionAction, saveProfileAction } from "@/app/actions";
import { openDatabase } from "@/db/client";
import { profiles } from "@/db/schema";
import { jobDescription } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";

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

const details = {
  name: "Alice Smith",
  about: "I build web apps.",
  github: "https://github.com/alice",
  portfolio: "https://alice.example.com",
};
const empty = { name: "", about: "", github: "", portfolio: "" };

let db: Awaited<ReturnType<typeof openDatabase>>;
let alice: string;
let bob: string;

beforeEach(async () => {
  db = await openDatabase();
  alice = (await createSession(db, await upsertGithubUser(db, { id: 101, login: "alice" }))).token;
  bob = (await createSession(db, await upsertGithubUser(db, { id: 202, login: "bob" }))).token;
  current.db = db;
  current.token = alice;
});

const read = async (token: string) => (await profileForSession(db, token, key))?.profile;

describe("letter details in the account", () => {
  it("keeps them encrypted and reads them back", async () => {
    await saveProfileForSession(db, alice, { skills: [], resume: null, details }, key);

    expect((await read(alice))?.details).toEqual(details);
    const [row] = await db.select().from(profiles);
    expect(JSON.stringify(row)).not.toContain("Alice Smith");
    expect(JSON.stringify(row)).not.toContain("github.com/alice");
  });

  it("does not show one user's details to another", async () => {
    await saveProfileForSession(db, alice, { skills: [], resume: null, details }, key);
    await saveProfileForSession(db, bob, { skills: ["Go"], resume: null }, key);

    expect((await read(bob))?.details).toBeUndefined();
  });

  it("keeps the details when a save does not mention them", async () => {
    await saveProfileForSession(db, alice, { skills: [], resume: null, details }, key);
    await saveProfileForSession(db, alice, { skills: ["Go"], resume: null }, key);

    expect((await read(alice))?.details).toEqual(details);
  });

  it("forgets the details when every field is empty", async () => {
    await saveProfileForSession(db, alice, { skills: [], resume: null, details }, key);
    await saveProfileForSession(db, alice, { skills: [], resume: null, details: empty }, key);

    expect((await read(alice))?.details).toBeUndefined();
    const [row] = await db.select().from(profiles);
    expect(row?.details).toBeNull();
  });

  it("is saved by the server action", async () => {
    expect(await saveProfileAction({ skills: ["React"], resume: null, details })).toBe(true);
    expect((await read(alice))?.details).toEqual(details);
  });

  it("is refused by the server action when a field is too long", async () => {
    const long = { ...details, about: "a".repeat(301) };
    expect(await saveProfileAction({ skills: [], resume: null, details: long })).toBe(false);
    expect(await db.select().from(profiles)).toHaveLength(0);
  });
});

describe("job description for the letter", () => {
  const job: Job = {
    source: "himalayas",
    externalId: "a",
    url: "https://example.com/a",
    title: "Full-stack Developer",
    company: "Acme",
    description: "Please mention the word **PEACE**.",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  };

  it("is read for one job, and is null for an unknown one", async () => {
    await saveJobs(db, [job]);

    expect(await jobDescription(db, "himalayas", "a")).toBe(job.description);
    expect(await jobDescription(db, "himalayas", "nope")).toBeNull();
    expect(await jobDescriptionAction("himalayas", "a")).toBe(job.description);
  });

  it("is not looked up for a broken request", async () => {
    expect(await jobDescriptionAction("himalayas", 5)).toBeNull();
    expect(await jobDescriptionAction(undefined, "a")).toBeNull();
  });
});
