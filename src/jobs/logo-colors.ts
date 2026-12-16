import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobs, logoColors } from "@/db/schema";

const DEFAULT_LIMIT = 400;
const CONCURRENCY = 8;

export async function updateLogoColors(
  db: Database,
  readColor: (url: string) => Promise<string | null>,
  options: { limit?: number } = {},
): Promise<{ tried: number; failed: number }> {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const pending = await db
    .selectDistinct({ url: jobs.logoUrl })
    .from(jobs)
    .leftJoin(logoColors, eq(logoColors.url, jobs.logoUrl))
    .where(and(isNotNull(jobs.logoUrl), isNull(logoColors.url)))
    .orderBy(jobs.logoUrl)
    .limit(limit);

  let failed = 0;
  // Several at once: one slow logo must not hold up the whole run.
  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    await Promise.all(
      pending.slice(i, i + CONCURRENCY).map(async (row) => {
        if (!row.url) return;
        try {
          const color = await readColor(row.url);
          await db.insert(logoColors).values({ url: row.url, color }).onConflictDoNothing();
        } catch {
          // Retried on the next run.
          failed++;
        }
      }),
    );
  }
  return { tried: pending.length, failed };
}
