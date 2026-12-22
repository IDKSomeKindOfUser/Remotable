import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@/account/profile";
import * as account from "@/account/profile";
import { createSession } from "@/account/session";
import { saveProfileAction } from "@/app/actions";
import { closeDatabase, type Database, openDatabase } from "@/db/client";
import { profiles } from "@/db/schema";

const key = randomBytes(32);
const original: Profile = {
  skills: [],
  resume: "Resume from the phone",
  details: { name: "Alice", about: "Phone edits", github: "", portfolio: "" },
};
const draft: Profile = {
  skills: ["React"],
  resume: "Resume from the laptop",
  details: { name: "Alice", about: "Laptop edits", github: "", portfolio: "" },
};

let db: Awaited<ReturnType<typeof openDatabase>>;
let aliceId: number;
let token: string;

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: token }) }),
}));
vi.mock("@/account/settings", () => ({ accountSettings: () => ({ key }) }));
vi.mock("@/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/client")>()),
  sharedDatabase: async () => db,
}));

beforeEach(async () => {
  db = await openDatabase();
  aliceId = await account.upsertGithubUser(db, { id: 101, login: "alice" });
  token = (await createSession(db, aliceId)).token;
});

afterEach(async () => {
  await closeDatabase(db);
});

const save: (
  db: Database,
  token: string | undefined,
  profile: Profile,
  key: Buffer,
  expected?: string | null,
) => Promise<boolean | "conflict"> = account.saveProfileForSession;

async function readAccount(
  sessionToken: string | undefined,
): Promise<{ login: string; profile: Profile; version: string | null } | null> {
  // The export is introduced by this feature. Report its absence as a failed contract check.
  expect("accountForSession" in account).toBe(true);
  return Reflect.get(account, "accountForSession")(db, sessionToken, key);
}

async function version(): Promise<string> {
  const value = (await readAccount(token))?.version;
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("A stored profile must have a nonempty string version");
  }
  return value;
}

describe("profile version", () => {
  it("reports a missing profile and keeps the legacy read shape", async () => {
    const empty = { login: "alice", profile: { skills: [], resume: null } };

    expect(await account.profileForSession(db, token, key)).toEqual(empty);
    expect(await readAccount(token)).toEqual({ ...empty, version: null });
    expect(await readAccount(undefined)).toBeNull();
  });

  it("distinguishes microseconds and reads the same version across database time zones", async () => {
    await save(db, token, original, key);
    await db.execute(sql`
      update profiles set updated_at = timestamptz '2026-12-22 12:00:00.123456+00'
      where user_id = ${aliceId}
    `);
    const first = await version();
    expect(await readAccount(token)).toEqual({ login: "alice", profile: original, version: first });
    expect(await account.profileForSession(db, token, key)).toEqual({
      login: "alice",
      profile: original,
    });

    await db.execute(sql`set time zone 'Pacific/Auckland'`);
    expect(await version()).toBe(first);
    await db.execute(sql`
      update profiles set updated_at = updated_at + interval '1 microsecond'
      where user_id = ${aliceId}
    `);
    expect(await version()).not.toBe(first);
  });

  it("creates only once when two sessions both expect no profile", async () => {
    const secondToken = (await createSession(db, aliceId)).token;
    const [first, second] = await Promise.all([
      save(db, token, original, key, null),
      save(db, secondToken, draft, key, null),
    ]);

    expect([first, second]).toContain(true);
    expect([first, second]).toContain("conflict");
    expect(await account.profileForSession(db, token, key)).toEqual({
      login: "alice",
      profile: first === true ? original : draft,
    });
  });

  it("accepts exactly one of two concurrent saves against the same version", async () => {
    const secondToken = (await createSession(db, aliceId)).token;
    await save(db, token, original, key);
    const expected = await version();
    const otherDraft = { ...original, resume: "A newer phone resume" };

    const [first, second] = await Promise.all([
      save(db, token, draft, key, expected),
      save(db, secondToken, otherDraft, key, expected),
    ]);

    expect([first, second]).toContain(true);
    expect([first, second]).toContain("conflict");
    const stored = await readAccount(token);
    expect(stored?.profile).toEqual(first === true ? draft : otherDraft);
    expect(stored?.version).not.toBe(expected);
    expect(await save(db, token, original, key, expected)).toBe("conflict");
    expect(await readAccount(token)).toEqual(stored);
  });

  it("does not recreate a removed profile on a versioned update", async () => {
    await save(db, token, original, key);
    const expected = await version();
    await db.delete(profiles).where(eq(profiles.userId, aliceId));

    expect(await save(db, token, draft, key, expected)).toBe("conflict");
    expect((await readAccount(token))?.version).toBeNull();
    expect(await db.select().from(profiles)).toHaveLength(0);
  });

  it("advances updated_at on each successful write even with a fixed database clock", async () => {
    await db.transaction(async (tx) => {
      // PostgreSQL transaction time stays fixed, so writing now() alone cannot advance it.
      const timestamp = async () => {
        const [row] = await tx
          .select({
            microseconds: sql<string>`(extract(epoch from ${profiles.updatedAt}) * 1000000)::bigint::text`,
          })
          .from(profiles)
          .where(eq(profiles.userId, aliceId));
        if (!row) throw new Error("Expected a stored profile");
        return BigInt(row.microseconds);
      };

      expect(await save(tx, token, original, key)).toBe(true);
      const initial = await timestamp();
      await account.seedSkills(tx, aliceId, ["Python"]);
      const seeded = await timestamp();
      expect(seeded).toBeGreaterThan(initial);
      expect((await account.profileForSession(tx, token, key))?.profile).toEqual({
        ...original,
        skills: ["Python"],
      });
      expect(await save(tx, token, draft, key)).toBe(true);
      expect(await timestamp()).toBeGreaterThan(seeded);
    });
  });

  it("leaves a user's version valid when another user's profile is saved", async () => {
    const bobId = await account.upsertGithubUser(db, { id: 202, login: "bob" });
    const bob = (await createSession(db, bobId)).token;
    await save(db, token, original, key);
    const expected = await version();

    expect(await save(db, bob, original, key, null)).toBe(true);
    expect(await version()).toBe(expected);
    expect(await save(db, token, draft, key, expected)).toBe(true);
    expect((await readAccount(bob))?.profile).toEqual(original);
  });

  it("refuses versioned writes without a session", async () => {
    expect(await save(db, undefined, original, key, null)).toBe(false);
    expect(await db.select().from(profiles)).toHaveLength(0);
  });
});

describe("saveProfileAction version", () => {
  it.each([
    ["number", { ...draft, version: 5 }],
    ["object", { ...draft, version: {} }],
  ])("rejects a %s version before writing", async (_label, payload) => {
    expect(await saveProfileAction(payload)).toBe(false);
    expect(await db.select().from(profiles)).toHaveLength(0);
  });

  it.each([
    ["missing", draft],
    ["undefined", { ...draft, version: undefined }],
  ])("lets a %s version create a profile but never replace one", async (_label, payload) => {
    expect(await saveProfileAction(payload)).toBe(true);
    await save(db, token, original, key);
    const before = await db.select().from(profiles);

    expect(await saveProfileAction(payload)).toBe("conflict");
    expect(await db.select().from(profiles)).toEqual(before);
  });

  it("uses null for creation and preserves the stored row when it already exists", async () => {
    expect(await saveProfileAction({ ...original, version: null })).toBe(true);
    const before = await db.select().from(profiles);

    expect(await saveProfileAction({ ...draft, version: null })).toBe("conflict");
    expect(await db.select().from(profiles)).toEqual(before);
  });

  it("forwards the supplied version and returns a stale save's conflict", async () => {
    await save(db, token, original, key);
    const expected = await version();

    expect(await saveProfileAction({ ...draft, version: expected })).toBe(true);
    const saved = await readAccount(token);
    expect(saved?.profile).toEqual(draft);
    expect(await saveProfileAction({ ...original, version: expected })).toBe("conflict");
    expect(await readAccount(token)).toEqual(saved);
  });
});
