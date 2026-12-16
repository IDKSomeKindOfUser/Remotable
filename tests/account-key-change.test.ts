import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { profileForSession, saveProfileForSession, upsertGithubUser } from "@/account/profile";
import { createSession } from "@/account/session";
import { openDatabase } from "@/db/client";
import { profiles } from "@/db/schema";

// Failure decision: when RESUME_KEY changes, the old resume and letter details can no
// longer be read. The user stays signed in (so they can still sign out, save again or
// delete the account) and sees those fields empty. Reading never wipes the stored data,
// so putting the old key back brings everything back.
describe("profile after RESUME_KEY changes", () => {
  const oldKey = randomBytes(32);
  const newKey = randomBytes(32);
  let db: Awaited<ReturnType<typeof openDatabase>>;
  let alice: string;

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db = await openDatabase();
    alice = (await createSession(db, await upsertGithubUser(db, { id: 101, login: "alice" })))
      .token;
    await saveProfileForSession(
      db,
      alice,
      {
        skills: ["React", "TypeScript"],
        resume: "Alice CV",
        details: { name: "Alice", about: "I build web apps.", github: "", portfolio: "" },
      },
      oldKey,
    );
  });

  it("keeps the user signed in with skills, and shows the unreadable fields as empty", async () => {
    expect(await profileForSession(db, alice, newKey)).toEqual({
      login: "alice",
      profile: { skills: ["React", "TypeScript"], resume: null },
    });
  });

  it("does not change the stored data, so the old key still reads it", async () => {
    const before = await db.select().from(profiles);
    await profileForSession(db, alice, newKey);
    expect(await db.select().from(profiles)).toEqual(before);

    expect(await profileForSession(db, alice, oldKey)).toEqual({
      login: "alice",
      profile: {
        skills: ["React", "TypeScript"],
        resume: "Alice CV",
        details: { name: "Alice", about: "I build web apps.", github: "", portfolio: "" },
      },
    });
  });

  it("still knows nobody without a valid session", async () => {
    expect(await profileForSession(db, "made-up", newKey)).toBeNull();
  });
});
