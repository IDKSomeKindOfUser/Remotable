import type { Database } from "@/db/client";
import { deleteExpiredJobs, saveJobs } from "@/jobs/store";
import { updateJobSkills } from "@/skills/store";
import type { FetchText, Source } from "@/sources/source";

export type SourceReport = { source: string; found: number } | { source: string; error: string };

/** Runs every source in turn. A failed source is reported and does not stop the others. */
export async function collectAll(
  db: Database,
  sources: Record<string, Source>,
  fetchText: FetchText,
  now: Date,
): Promise<SourceReport[]> {
  const report: SourceReport[] = [];
  for (const [source, collect] of Object.entries(sources)) {
    try {
      const found = await collect(fetchText);
      await saveJobs(db, found);
      report.push({ source, found: found.length });
    } catch (error) {
      report.push({ source, error: error instanceof Error ? error.message : String(error) });
    }
  }
  await deleteExpiredJobs(db, now);
  await updateJobSkills(db);
  return report;
}
