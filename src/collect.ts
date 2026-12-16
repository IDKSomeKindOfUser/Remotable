import type { Database } from "@/db/client";
import { markCollected } from "@/jobs/feed-cache";
import { updateLogoColors } from "@/jobs/logo-colors";
import { readLogoColor } from "@/jobs/read-logo-color";
import { createSalaryConverter } from "@/jobs/salary";
import { deleteExpiredJobs, saveJobs } from "@/jobs/store";
import { isOpenApplication } from "@/jobs/tech-title";
import { type ModelOptions, updateModelSkills } from "@/skills/model";
import { updateJobSkills } from "@/skills/store";
import { updateDescriptions } from "@/sources/artificialintelligencejobs-descriptions";
import type { FetchText, Source } from "@/sources/source";

export type SourceReport = { source: string; found: number } | { source: string; error: string };

/**
 * Runs every source in turn. A failed source is reported and does not stop the others.
 * `log` gets a line with the time of every step, so a slow run shows where the time went.
 */
export async function collectAll(
  db: Database,
  sources: Record<string, Source>,
  fetchText: FetchText,
  now: Date,
  log: (line: string) => void = () => {},
  model?: ModelOptions,
): Promise<SourceReport[]> {
  const started = Date.now();
  const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;
  const report: SourceReport[] = [];
  const convertSalary = createSalaryConverter(fetchText);
  for (const [source, collect] of Object.entries(sources)) {
    try {
      const found = (await collect(fetchText)).filter((job) => !isOpenApplication(job.title));
      const converted = await Promise.all(
        found.map(async (job) => ({ ...job, salary: await convertSalary(job.salary) })),
      );
      await saveJobs(db, converted);
      report.push({ source, found: found.length });
    } catch (error) {
      report.push({ source, error: error instanceof Error ? error.message : String(error) });
    }
    log(`${source} done at ${seconds()}`);
  }
  await deleteExpiredJobs(db, now);
  try {
    await updateDescriptions(db, fetchText, { log });
    log(`aijobs descriptions done at ${seconds()}`);
  } catch (error) {
    log(`aijobs descriptions failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (model) {
    try {
      await updateModelSkills(db, { ...model, log });
      log(`model skills done at ${seconds()}`);
    } catch (error) {
      log(`model skills failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  await updateJobSkills(db);
  log(`skills done at ${seconds()}`);
  try {
    const { tried, failed } = await updateLogoColors(db, readLogoColor);
    log(`logo colours: ${failed} of ${tried} failed, done at ${seconds()}`);
  } catch (error) {
    log(`logo colours failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await markCollected(db, new Date());
    log(`collect stamped at ${seconds()}`);
  } catch (error) {
    log(`collect stamp failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return report;
}
