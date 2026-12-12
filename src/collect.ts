import type { Database } from "@/db/client";
import { createSalaryConverter } from "@/jobs/salary";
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
  const convertSalary = createSalaryConverter(fetchText);
  for (const [source, collect] of Object.entries(sources)) {
    try {
      const found = await collect(fetchText);
      const converted = await Promise.all(
        found.map(async (job) => ({ ...job, salary: await convertSalary(job.salary) })),
      );
      await saveJobs(db, converted);
      report.push({ source, found: found.length });
    } catch (error) {
      report.push({ source, error: error instanceof Error ? error.message : String(error) });
    }
  }
  await deleteExpiredJobs(db, now);
  await updateJobSkills(db);
  return report;
}
