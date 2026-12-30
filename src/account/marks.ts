import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobMarks, users } from "@/db/schema";
import { activeRows, applyOps, type MarkOp, type MarkRow } from "@/marks/merge";
import { validateSession } from "./session";

function sameRow(a: MarkRow, b: MarkRow): boolean {
  return (
    a.kind === b.kind &&
    a.at === b.at &&
    a.changed === b.changed &&
    a.title === b.title &&
    a.company === b.company &&
    a.url === b.url &&
    a.keys.length === b.keys.length &&
    a.keys.every((key, index) => key === b.keys[index])
  );
}

/**
 * Adds the changes of one browser to the signed-in user's marks and returns the result.
 * Null, with nothing changed, without a valid session or when the browser holds the marks
 * of another user. An error rolls everything back.
 */
export async function syncMarksForSession(
  db: Database,
  token: string | undefined,
  owner: string,
  ops: MarkOp[],
  now = new Date(),
): Promise<MarkRow[] | null> {
  const session = await validateSession(db, token, now);
  if (session === null || String(session.userId) !== owner) return null;
  const { userId } = session;

  return db.transaction(async (tx) => {
    // Two devices of one user wait for each other here, so no change is lost.
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (user === undefined) return null;

    const saved = await tx
      .select()
      .from(jobMarks)
      .where(eq(jobMarks.userId, userId))
      .orderBy(jobMarks.changedAt, jobMarks.jobKey);
    const before = new Map<string, MarkRow>();
    for (const row of saved) {
      const { jobKey, kind, keys, title, company, url } = row;
      const at = row.markedAt.getTime();
      before.set(jobKey, { kind, at, keys, title, company, url, changed: row.changedAt.getTime() });
    }

    const after = applyOps([...before.values()], ops, now.getTime());
    const values: (typeof jobMarks.$inferInsert)[] = [];
    const gone = new Set(before.keys());
    for (const row of after) {
      const jobKey = row.keys[0];
      if (jobKey === undefined) continue;
      gone.delete(jobKey);
      const old = before.get(jobKey);
      if (old !== undefined && sameRow(old, row)) continue;
      const { kind, keys, title, company, url } = row;
      const markedAt = new Date(row.at);
      const changedAt = new Date(row.changed);
      values.push({ userId, jobKey, keys, kind, markedAt, changedAt, title, company, url });
    }

    if (gone.size > 0) {
      await tx
        .delete(jobMarks)
        .where(and(eq(jobMarks.userId, userId), inArray(jobMarks.jobKey, [...gone])));
    }
    if (values.length > 0) {
      await tx
        .insert(jobMarks)
        .values(values)
        .onConflictDoUpdate({
          target: [jobMarks.userId, jobMarks.jobKey],
          set: {
            keys: sql`excluded.keys`,
            kind: sql`excluded.kind`,
            markedAt: sql`excluded.marked_at`,
            changedAt: sql`excluded.changed_at`,
            title: sql`excluded.title`,
            company: sql`excluded.company`,
            url: sql`excluded.url`,
          },
        });
    }
    return activeRows(after);
  });
}
