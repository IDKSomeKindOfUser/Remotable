import { and, desc, eq, like } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { jobModelSkills, jobs } from "@/db/schema";
import { detectJobLanguage } from "@/jobs/job";
import { htmlToText } from "./html";
import type { FetchText } from "./source";

const PAGE_PREFIX = "https://artificialintelligencejobs.co/jobs/";
/** The vacancy was taken down: says nothing about the health of the site. */
const GONE_PATTERN = /^(404|410) /;
const SCRIPT_PATTERN = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

/** The live site keeps the posting inside "@graph" next to the breadcrumbs. */
const graphSchema = z.object({ "@graph": z.array(z.unknown()) });

const postingSchema = z.object({
  "@type": z.literal("JobPosting"),
  description: z.string(),
});

function descriptionFromPage(html: string): string {
  for (const match of html.matchAll(SCRIPT_PATTERN)) {
    let data: unknown;
    try {
      data = JSON.parse(match[1] ?? "");
    } catch {
      continue;
    }
    const graph = graphSchema.safeParse(data);
    const nodes = graph.success ? graph.data["@graph"] : [data];
    const parsed = nodes.map((node) => postingSchema.safeParse(node)).find((node) => node.success);
    if (!parsed) continue;
    const text = htmlToText(parsed.data.description);
    if (text === "") throw new Error("empty description");
    return text;
  }
  throw new Error("no JobPosting");
}

/**
 * Fetches vacancy pages for aijobs jobs that have no description yet.
 * A failed page is skipped and left for the next run; five failures in a row stop the step.
 * Removed pages (404, 410) do not count as failures.
 */
export async function updateDescriptions(
  db: Database,
  fetchText: FetchText,
  options: { limit?: number; log?: (line: string) => void } = {},
): Promise<void> {
  const { limit = 200, log = () => {} } = options;
  const rows = await db
    .select({ id: jobs.id, url: jobs.url, title: jobs.title })
    .from(jobs)
    .where(
      and(eq(jobs.source, "aijobs"), eq(jobs.description, ""), like(jobs.url, `${PAGE_PREFIX}%`)),
    )
    .orderBy(desc(jobs.publishedAt), desc(jobs.id))
    .limit(limit);
  if (rows.length === 0) return;

  let asked = 0;
  let filled = 0;
  let failures = 0;
  let lastError = "";
  let stopped: string | null = null;

  for (const row of rows) {
    asked += 1;
    let description: string;
    try {
      description = descriptionFromPage(await fetchText(row.url));
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (GONE_PATTERN.test(lastError)) continue;
      failures += 1;
      if (failures >= 5) {
        stopped = `5 failures in a row (${lastError})`;
        break;
      }
      continue;
    }

    failures = 0;
    await db
      .update(jobs)
      .set({ description, language: detectJobLanguage(row.title, description) })
      .where(eq(jobs.id, row.id));
    await db.delete(jobModelSkills).where(eq(jobModelSkills.jobId, row.id));
    filled += 1;
  }

  log(`aijobs descriptions: filled ${filled} of ${asked}${stopped ? `, stopped: ${stopped}` : ""}`);
}
