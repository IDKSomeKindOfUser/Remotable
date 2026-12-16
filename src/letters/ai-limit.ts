import { and, count, eq, gt, lte } from "drizzle-orm";
import type { Database } from "@/db/client";
import { aiRequests } from "@/db/schema";

/** How often the free external model may be asked: per signed-in user and for the whole site. */
export const AI_LIMITS = { perUserHour: 5, siteDay: 200 };

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Records one AI request of the user, or returns false when a limit is reached.
 * Every attempt counts, a failed one too: it still reaches the model.
 */
export async function takeAiRequest(
  db: Database,
  userId: number,
  now = new Date(),
): Promise<boolean> {
  await db.delete(aiRequests).where(lte(aiRequests.createdAt, new Date(now.getTime() - DAY_MS)));

  const [site] = await db.select({ total: count() }).from(aiRequests);
  if ((site?.total ?? 0) >= AI_LIMITS.siteDay) return false;

  const hourAgo = new Date(now.getTime() - HOUR_MS);
  const [mine] = await db
    .select({ total: count() })
    .from(aiRequests)
    .where(and(eq(aiRequests.userId, userId), gt(aiRequests.createdAt, hourAgo)));
  if ((mine?.total ?? 0) >= AI_LIMITS.perUserHour) return false;

  await db.insert(aiRequests).values({ userId, createdAt: now });
  return true;
}
