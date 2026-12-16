import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { sessions, users } from "@/db/schema";

export const SESSION_COOKIE = "remotable_session";
export const SESSION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A new session; the token goes to the cookie, only its hash to the database. */
export async function createSession(
  db: Database,
  userId: number,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS);
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  return { token, expiresAt };
}

/** The signed-in user, or null. An expired session is deleted. */
export async function validateSession(
  db: Database,
  token: string | undefined,
  now = new Date(),
): Promise<{ userId: number; login: string } | null> {
  if (!token) return null;
  const id = hashToken(token);
  const [row] = await db
    .select({ userId: sessions.userId, login: users.login, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id));
  if (row === undefined) return null;
  if (row.expiresAt.getTime() <= now.getTime()) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  return { userId: row.userId, login: row.login };
}

export async function deleteSession(db: Database, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}
