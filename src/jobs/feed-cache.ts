import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { collectStamp } from "@/db/schema";
import { type FeedJob, loadFeedJobs } from "./feed";

const MAX_AGE_MS = 60 * 60 * 1000;
const STAMP_ID = 1;

type CacheEntry = {
  stamp: number | null;
  loadedAt: number;
  jobs: Promise<FeedJob[]>;
};

const cache = new WeakMap<Database, CacheEntry>();

/** Records that a collect has finished, so the site reloads the feed jobs. */
export async function markCollected(db: Database, at: Date): Promise<void> {
  await db
    .insert(collectStamp)
    .values({ id: STAMP_ID, finishedAt: at })
    .onConflictDoUpdate({
      target: collectStamp.id,
      set: { finishedAt: at },
    });
}

/** The feed jobs, kept in memory until the next collect finishes or an hour passes. */
export async function cachedFeedJobs(db: Database, now: number = Date.now()): Promise<FeedJob[]> {
  let stamp: number | null;
  try {
    const [row] = await db
      .select({ finishedAt: collectStamp.finishedAt })
      .from(collectStamp)
      .where(eq(collectStamp.id, STAMP_ID));
    stamp = row ? row.finishedAt.getTime() : null;
  } catch {
    return loadFeedJobs(db);
  }

  const cached = cache.get(db);
  if (cached && cached.stamp === stamp && now - cached.loadedAt < MAX_AGE_MS) {
    return cached.jobs;
  }

  const jobs = loadFeedJobs(db);
  const entry: CacheEntry = { stamp, loadedAt: now, jobs };
  cache.set(db, entry);
  jobs.catch(() => {
    if (cache.get(db) === entry) cache.delete(db);
  });
  return jobs;
}
