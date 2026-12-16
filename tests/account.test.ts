import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { decryptText, encryptText, parseResumeKey } from "@/account/crypto";
import {
  deleteAccountForSession,
  profileForSession,
  saveProfileForSession,
  upsertGithubUser,
} from "@/account/profile";
import { createSession, SESSION_DAYS, validateSession } from "@/account/session";
import { openDatabase } from "@/db/client";
import { profiles, sessions, users } from "@/db/schema";

const key = randomBytes(32);
const DAY = 24 * 60 * 60 * 1000;

describe("resume encryption", () => {
  it("reads back what it wrote, with a new nonce every time", () => {
    const text = "Alisher, fullstack: React, Node.js. Бишкек.";
    const first = encryptText(text, key);
    const second = encryptText(text, key);
    expect(first).not.toBe(second);
    expect(first).not.toContain("React");
    expect(decryptText(first, key)).toBe(text);
    expect(decryptText(second, key)).toBe(text);
  });

  it("refuses a changed value and a wrong key", () => {
    const value = encryptText("secret resume", key);
    const last = value.at(-2) === "A" ? "B" : "A";
    const changed = `${value.slice(0, -2)}${last}${value.at(-1)}`;
    expect(() => decryptText(changed, key)).toThrow();
    expect(() => decryptText(value, randomBytes(32))).toThrow();
  });

  it("takes a 32-byte key in base64 and nothing else", () => {
    const raw = randomBytes(32);
    expect(parseResumeKey(raw.toString("base64")).equals(raw)).toBe(true);
    expect(() => parseResumeKey(undefined)).toThrow(/RESUME_KEY/);
    expect(() => parseResumeKey("")).toThrow(/RESUME_KEY/);
    expect(() => parseResumeKey(randomBytes(16).toString("base64"))).toThrow(/RESUME_KEY/);
  });
});

describe("sessions", () => {
  let db: Awaited<ReturnType<typeof openDatabase>>;
  let userId: number;

  beforeEach(async () => {
    db = await openDatabase();
    userId = await upsertGithubUser(db, { id: 101, login: "alice" });
  });

  it("finds the user by the cookie token and keeps only its hash", async () => {
    const now = new Date("2026-12-16T10:00:00Z");
    const { token, expiresAt } = await createSession(db, userId, now);
    expect(expiresAt.getTime()).toBe(now.getTime() + SESSION_DAYS * DAY);
    expect(token.length).toBeGreaterThanOrEqual(40);

    const stored = await db.select().from(sessions);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).not.toBe(token);

    expect(await validateSession(db, token, now)).toEqual({ userId, login: "alice" });
  });

  it("knows no missing, made-up or expired token, and removes the expired one", async () => {
    const now = new Date("2026-12-16T10:00:00Z");
    const { token } = await createSession(db, userId, now);

    expect(await validateSession(db, undefined, now)).toBeNull();
    expect(await validateSession(db, "", now)).toBeNull();
    expect(await validateSession(db, `${token}x`, now)).toBeNull();

    const later = new Date(now.getTime() + (SESSION_DAYS + 1) * DAY);
    expect(await validateSession(db, token, later)).toBeNull();
    expect(await db.select().from(sessions)).toHaveLength(0);
  });
});

describe("profile", () => {
  let db: Awaited<ReturnType<typeof openDatabase>>;
  let alice: string;
  let bob: string;

  beforeEach(async () => {
    db = await openDatabase();
    alice = (await createSession(db, await upsertGithubUser(db, { id: 101, login: "alice" })))
      .token;
    bob = (await createSession(db, await upsertGithubUser(db, { id: 202, login: "bob" }))).token;
  });

  it("starts empty and keeps canonical skills with the resume", async () => {
    expect(await profileForSession(db, alice, key)).toEqual({
      login: "alice",
      profile: { skills: [], resume: null },
    });

    const saved = await saveProfileForSession(
      db,
      alice,
      { skills: ["react.js", "ReactJS", "TypeScript", "no such skill"], resume: "Alice CV" },
      key,
    );
    expect(saved).toBe(true);
    expect(await profileForSession(db, alice, key)).toEqual({
      login: "alice",
      profile: { skills: ["React", "TypeScript"], resume: "Alice CV" },
    });
  });

  it("never stores the resume as plain text, and an empty resume means none", async () => {
    await saveProfileForSession(db, alice, { skills: [], resume: "Alice secret CV" }, key);
    const [row] = await db.select().from(profiles);
    expect(row?.resume).toBeTruthy();
    expect(row?.resume).not.toContain("Alice");

    await saveProfileForSession(db, alice, { skills: [], resume: "   " }, key);
    expect((await profileForSession(db, alice, key))?.profile.resume).toBeNull();
  });

  it("does not show one user's resume to another", async () => {
    await saveProfileForSession(db, alice, { skills: ["React"], resume: "Alice CV" }, key);

    expect(await profileForSession(db, bob, key)).toEqual({
      login: "bob",
      profile: { skills: [], resume: null },
    });
    await saveProfileForSession(db, bob, { skills: ["Go"], resume: "Bob CV" }, key);
    expect((await profileForSession(db, alice, key))?.profile).toEqual({
      skills: ["React"],
      resume: "Alice CV",
    });
  });

  it("does nothing without a valid session", async () => {
    expect(await profileForSession(db, undefined, key)).toBeNull();
    expect(await profileForSession(db, "made-up", key)).toBeNull();
    expect(await saveProfileForSession(db, "made-up", { skills: ["Go"], resume: "x" }, key)).toBe(
      false,
    );
    expect(await deleteAccountForSession(db, "made-up")).toBe(false);
    expect(await db.select().from(profiles)).toHaveLength(0);
    expect(await db.select().from(users)).toHaveLength(2);
  });

  it("deletes the user with sessions and resume, and leaves others alone", async () => {
    await saveProfileForSession(db, alice, { skills: ["React"], resume: "Alice CV" }, key);
    await saveProfileForSession(db, bob, { skills: ["Go"], resume: "Bob CV" }, key);

    expect(await deleteAccountForSession(db, alice)).toBe(true);

    expect(await profileForSession(db, alice, key)).toBeNull();
    expect(await db.select().from(users).where(eq(users.githubId, 101))).toHaveLength(0);
    expect(await db.select().from(profiles)).toHaveLength(1);
    expect(await db.select().from(sessions)).toHaveLength(1);
    expect((await profileForSession(db, bob, key))?.profile.resume).toBe("Bob CV");
  });

  it("keeps one user per GitHub account and follows a renamed login", async () => {
    const first = await upsertGithubUser(db, { id: 101, login: "alice" });
    const again = await upsertGithubUser(db, { id: 101, login: "alice-new" });
    expect(again).toBe(first);
    expect((await profileForSession(db, alice, key))?.login).toBe("alice-new");
  });
});
