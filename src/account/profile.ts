import { eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { profiles, users } from "@/db/schema";
import type { LetterProfile } from "@/letters/template";
import { canonical } from "@/skills/user-skills";
import { decryptText, encryptText } from "./crypto";
import { validateSession } from "./session";

export type Profile = { skills: string[]; resume: string | null; details?: LetterProfile };

function readDetails(value: string, key: Buffer): LetterProfile {
  const parsed: unknown = JSON.parse(decryptText(value, key));
  const data =
    parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const text = (field: unknown) => (typeof field === "string" ? field : "");
  return {
    name: text(data.name),
    about: text(data.about),
    github: text(data.github),
    portfolio: text(data.portfolio),
  };
}

function cleanDetails(details: LetterProfile): LetterProfile {
  return {
    name: details.name.trim(),
    about: details.about.trim(),
    github: details.github.trim(),
    portfolio: details.portfolio.trim(),
  };
}

/** The user for a GitHub account, created on the first sign-in. The login follows renames. */
export async function upsertGithubUser(
  db: Database,
  user: { id: number; login: string },
): Promise<number> {
  const [row] = await db
    .insert(users)
    .values({ githubId: user.id, login: user.login })
    .onConflictDoUpdate({ target: users.githubId, set: { login: user.login } })
    .returning({ id: users.id });
  if (row === undefined) throw new Error("User was not saved");
  return row.id;
}

/** Gives skills to a user who has none yet, such as skills picked before signing in. */
export async function seedSkills(db: Database, userId: number, skills: string[]): Promise<void> {
  const names = canonical(skills);
  if (names.length === 0) return;
  await db
    .insert(profiles)
    .values({ userId, skills: names })
    .onConflictDoUpdate({
      target: profiles.userId,
      set: { skills: names, updatedAt: sql`now()` },
      setWhere: sql`cardinality(${profiles.skills}) = 0`,
    });
}

// Every function below takes the session token, never a user id from the request,
// so a visitor can only reach their own data.

/** The signed-in user's login and profile, or null without a valid session. */
export async function profileForSession(
  db: Database,
  token: string | undefined,
  key: Buffer,
): Promise<{ login: string; profile: Profile } | null> {
  const session = await validateSession(db, token);
  if (session === null) return null;
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, session.userId));
  const profile: Profile = { skills: row?.skills ?? [], resume: null };
  // A changed RESUME_KEY makes the old fields unreadable. The user stays signed in and
  // sees them empty; the stored data is left as is, so the old key brings it back.
  try {
    if (row?.resume) profile.resume = decryptText(row.resume, key);
    if (row?.details) profile.details = readDetails(row.details, key);
  } catch (error) {
    console.error("Could not decrypt the profile; is RESUME_KEY the same as before?", error);
    profile.resume = null;
    delete profile.details;
  }
  return { login: session.login, profile };
}

/** Replaces the signed-in user's skills and resume. False without a valid session. */
export async function saveProfileForSession(
  db: Database,
  token: string | undefined,
  profile: Profile,
  key: Buffer,
): Promise<boolean> {
  const session = await validateSession(db, token);
  if (session === null) return false;
  const text = profile.resume?.trim() ?? "";
  const values: { skills: string[]; resume: string | null; details?: string | null } = {
    skills: canonical(profile.skills),
    resume: text === "" ? null : encryptText(text, key),
  };
  if (profile.details !== undefined) {
    const cleaned = cleanDetails(profile.details);
    const blank =
      cleaned.name === "" &&
      cleaned.about === "" &&
      cleaned.github === "" &&
      cleaned.portfolio === "";
    values.details = blank ? null : encryptText(JSON.stringify(cleaned), key);
  }
  await db
    .insert(profiles)
    .values({ userId: session.userId, ...values })
    .onConflictDoUpdate({ target: profiles.userId, set: { ...values, updatedAt: sql`now()` } });
  return true;
}

/** Deletes the signed-in user with all sessions and the profile. False without a valid session. */
export async function deleteAccountForSession(
  db: Database,
  token: string | undefined,
): Promise<boolean> {
  const session = await validateSession(db, token);
  if (session === null) return false;
  await db.delete(users).where(eq(users.id, session.userId));
  return true;
}
