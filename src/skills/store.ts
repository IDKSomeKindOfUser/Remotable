import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobModelSkills, jobSkills, jobs, skills } from "@/db/schema";
import { SKILLS } from "./catalog";
import { extractSkills, type FoundSkill } from "./extract";

const ORDER = new Map(SKILLS.map((skill, index) => [skill.name, index]));

/** Stores every catalog skill and refreshes the skills found in every job. */
export async function updateJobSkills(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(skills)
      .values(SKILLS.map((skill) => ({ name: skill.name })))
      .onConflictDoNothing();

    const skillRows = await tx.select({ id: skills.id, name: skills.name }).from(skills);
    const idByName = new Map(skillRows.map((row) => [row.name, row.id]));

    const jobRows = await tx
      .select({ id: jobs.id, title: jobs.title, description: jobs.description })
      .from(jobs);
    const modelRows = await tx
      .select({ jobId: jobModelSkills.jobId, skills: jobModelSkills.skills })
      .from(jobModelSkills);
    const byJob = new Map(modelRows.map((row) => [row.jobId, row.skills]));

    // Every job is refreshed, so old links go in one delete and new ones in a few inserts.
    await tx.delete(jobSkills);
    const links = jobRows.flatMap((job) => {
      const found = byJob.get(job.id) ?? extractSkills(job.title, job.description);
      // A stored model answer may name a skill that has since left the catalog.
      return found
        .filter((skill) => idByName.has(skill.name))
        .map((skill) => ({
          jobId: job.id,
          skillId: idByName.get(skill.name) as number,
          required: skill.required,
        }));
    });
    for (let i = 0; i < links.length; i += 1000) {
      await tx.insert(jobSkills).values(links.slice(i, i + 1000));
    }
  });
}

/** Skills of every job, ordered by job id and by catalog order inside a job. */
export async function listJobSkills(
  db: Database,
): Promise<{ source: string; externalId: string; skills: FoundSkill[] }[]> {
  const jobRows = await db
    .select({ id: jobs.id, source: jobs.source, externalId: jobs.externalId })
    .from(jobs)
    .orderBy(jobs.id);

  const skillRows = await db
    .select({ jobId: jobSkills.jobId, name: skills.name, required: jobSkills.required })
    .from(jobSkills)
    .innerJoin(skills, eq(skills.id, jobSkills.skillId));

  const byJob = new Map<number, FoundSkill[]>();
  for (const row of skillRows) {
    const list = byJob.get(row.jobId) ?? [];
    list.push({ name: row.name, required: row.required });
    byJob.set(row.jobId, list);
  }

  return jobRows.map((job) => {
    const found = byJob.get(job.id) ?? [];
    found.sort((a, b) => (ORDER.get(a.name) ?? 0) - (ORDER.get(b.name) ?? 0));
    return { source: job.source, externalId: job.externalId, skills: found };
  });
}
