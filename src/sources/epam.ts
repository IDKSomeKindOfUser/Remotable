import { z } from "zod";
import type { Job } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

const origin = "https://careers.epam.com";
const listingUrl = `${origin}/en/jobs/kyrgyzstan`;
const sitemapUrl = `${origin}/sitemap.xml.gz`;
// The independent index supplies candidate IDs. Only official EPAM pages supply job data.
const indexUrl = "https://epam-ai-vacancies.onrender.com/jobs?country=Kyrgyzstan&limit=100";
const namedPlace = z.object({ name: z.string().trim().min(1) });
const lines = z.array(z.string()).nullish().catch(null);
const posting = z.object({
  uid: z.string().min(1),
  name: z.string().trim().min(1),
  country: z.array(namedPlace),
  city: z.array(namedPlace).nullish(),
  vacancy_type: z.string().nullish(),
  is_expired: z.literal(false),
  is_hidden: z.literal(false),
  created_at: z.iso.datetime({ offset: true }),
  description: z.string().nullish().catch(null),
  category: z
    .object({
      responsibilities: lines,
      requirements: lines,
      nice_to_have: lines,
      technologies: lines,
    })
    .nullish()
    .catch(null),
  seo: z.object({ url: z.string().regex(/^\/en\/vacancy\/[\w-]+$/) }),
});
const page = z.object({
  props: z.object({ pageProps: z.object({ jobs: z.object({ jobs: z.array(z.unknown()) }) }) }),
});
const indexPage = z.object({
  total: z.number().int().nonnegative(),
  results: z.array(z.object({ blt: z.string().nullish() })),
});
const detailPage = z.object({
  props: z.object({ pageProps: z.object({ job: z.unknown() }).passthrough() }),
});

/** The posting text for finding skills; the site itself does not show it. */
function descriptionOf(job: z.infer<typeof posting>): string {
  const sections = [
    ["Responsibilities", job.category?.responsibilities],
    ["Requirements", job.category?.requirements],
    ["Technologies", job.category?.technologies],
    ["Nice to have", job.category?.nice_to_have],
  ] as const;
  return [
    htmlToText(job.description ?? ""),
    ...sections.map(([heading, items]) =>
      items?.length
        ? [`${heading}:`, ...items.map((item) => `- ${htmlToText(item)}`)].join("\n")
        : "",
    ),
  ]
    .filter((part) => part !== "")
    .join("\n\n");
}

function nextData(html: string): unknown {
  const data = /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  if (!data) throw new Error("EPAM careers page has no listing data");
  return JSON.parse(data);
}

async function indexedPostings(fetchText: FetchText, seen: Set<string>): Promise<unknown[]> {
  const ids = new Set<string>();
  for (let offset = 0; ; ) {
    const data = indexPage.parse(JSON.parse(await fetchText(`${indexUrl}&offset=${offset}`)));
    for (const { blt } of data.results) {
      if (blt && /^blt[a-z0-9]+$/.test(blt)) ids.add(blt);
    }
    offset += data.results.length;
    if (offset >= data.total) break;
    if (data.results.length === 0) throw new Error("EPAM index pagination stopped early");
  }

  const sitemap = await fetchText(sitemapUrl);
  const urls = new Map<string, string>();
  for (const [, url, id] of sitemap.matchAll(
    /<loc>(https:\/\/careers\.epam\.com\/en\/vacancy\/[\w-]*?(blt[a-z0-9]+)(?:_en)?)<\/loc>/g,
  )) {
    if (url && id && ids.has(id) && !seen.has(id)) urls.set(id, url);
  }
  if (urls.size === 0 && [...ids].some((id) => !seen.has(id))) {
    throw new Error("EPAM index has no matching official sitemap entries");
  }

  const entries = [...urls];
  const result: unknown[] = [];
  let requested = 0;
  let failed = 0;
  let streak = 0;
  for (let offset = 0; offset < entries.length && streak < 5; offset += 2) {
    const outcomes = await Promise.all(
      entries.slice(offset, offset + 2).map(async ([id, url]) => {
        try {
          const { job } = detailPage.parse(nextData(await fetchText(url))).props.pageProps;
          return { job: posting.safeParse(job).data?.uid === id ? job : null, failed: false };
        } catch (error) {
          const closed = error instanceof Error && /^(404|410) from /.test(error.message);
          return { job: null, failed: !closed };
        }
      }),
    );
    requested += outcomes.length;
    for (const outcome of outcomes) {
      if (outcome.failed) {
        failed++;
        streak++;
      } else {
        // The fifth failure stops collection even if its batch partner was read.
        if (streak < 5) streak = 0;
        if (outcome.job !== null) result.push(outcome.job);
      }
    }
  }
  if (failed > 0) {
    console.log(`::warning title=EPAM::${failed} of ${requested} vacancy pages failed`);
  }
  if (result.length === 0 && failed > 0) {
    throw new Error("EPAM vacancy pages failed");
  }
  return result;
}

export async function collectEpam(fetchText: FetchText): Promise<Job[]> {
  const { jobs } = page.parse(nextData(await fetchText(listingUrl))).props.pageProps.jobs;
  const seen = new Set(
    jobs.flatMap((raw) => {
      const parsed = posting.safeParse(raw);
      return parsed.success ? [parsed.data.uid] : [];
    }),
  );
  const additional = await indexedPostings(fetchText, seen).catch((error: unknown) => {
    console.warn("EPAM extended listing failed:", error instanceof Error ? error.message : error);
    return [];
  });
  const collectedAt = Date.now();
  // The nightly run renews listings; three days let them survive failed runs.
  const expiresAt = new Date(collectedAt + 72 * 60 * 60 * 1000);
  const result: Job[] = [];

  for (const raw of [...jobs, ...additional]) {
    const parsed = posting.safeParse(raw);
    if (!parsed.success) continue;
    const job = parsed.data;
    const publishedAt = new Date(job.created_at);
    const countries = countriesIn(job.country.map(({ name }) => name).join(", "));
    if (!countries.includes("KG") || !isTechTitle(job.name) || +publishedAt > collectedAt) continue;

    const format = job.vacancy_type?.toLowerCase();
    const local = format === "office" || format === "hybrid";
    const city = local && countries.length === 1 ? job.city?.[0]?.name : undefined;
    result.push({
      source: "company",
      externalId: `epam:${job.uid}`,
      url: `${origin}${job.seo.url}`,
      title: job.name,
      company: "EPAM",
      description: descriptionOf(job),
      location: { kind: "countries", countries },
      seniority: levelsFromTitle(job.name),
      salary: null,
      publishedAt,
      expiresAt,
      ...(format === "remote" ? {} : { workFormat: local ? format : "unknown" }),
      ...(city ? { city } : {}),
    });
  }
  return result;
}
