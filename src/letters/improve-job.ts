import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { countryName } from "@/app/_components/countries";
import type { Database } from "@/db/client";
import { jobs, sourceEnum } from "@/db/schema";
import { ABOUT_MAX } from "@/letters/details";
import { improveParagraph } from "@/letters/improve";
import { normalizeSkill } from "@/skills/normalize";

const improveInput = z.object({
  source: z.enum(sourceEnum.enumValues),
  externalId: z.string().min(1).max(200),
  skills: z.array(z.string().max(80)).max(300),
  about: z.string().max(ABOUT_MAX),
  country: z.string().max(10),
});

/** Asks the model for one extra paragraph for a stored job. Null on bad input or failure. */
export async function improveForJob(
  db: Database,
  input: unknown,
  options: { fetch: typeof fetch; timeoutMs?: number },
): Promise<string | null> {
  const parsed = improveInput.safeParse(input);
  if (!parsed.success) return null;

  const data = parsed.data;
  const [row] = await db
    .select({ title: jobs.title, company: jobs.company, description: jobs.description })
    .from(jobs)
    .where(and(eq(jobs.source, data.source), eq(jobs.externalId, data.externalId)))
    .limit(1);
  if (row === undefined) return null;

  const skills: string[] = [];
  for (const raw of data.skills) {
    const normalized = normalizeSkill(raw);
    if (normalized !== null && !skills.includes(normalized)) skills.push(normalized);
    if (skills.length >= 30) break;
  }

  return improveParagraph(
    {
      title: row.title,
      company: row.company,
      description: row.description,
      skills,
      about: data.about,
      country: countryName(data.country, "en") ?? "",
    },
    options,
  );
}
