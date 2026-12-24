import { expect, test } from "vitest";
import { buildFeed, type FeedFilters } from "@/jobs/feed";
import { sources } from "@/sources";
import { collectEpam } from "@/sources/epam";

test("collects active EPAM jobs in Kyrgyzstan and filters the three work formats", async () => {
  const posting = {
    name: "Senior Python Engineer",
    country: [{ name: "Kyrgyzstan" }],
    created_at: "2026-11-20T10:05:19.577Z",
    is_expired: false,
    is_hidden: false,
  };
  const jobs = [
    { ...posting, uid: "office", vacancy_type: "Office", city: [{ name: "Bishkek" }] },
    { ...posting, uid: "hybrid", vacancy_type: "Hybrid" },
    {
      ...posting,
      uid: "remote",
      country: [{ name: "Kazakhstan" }, ...posting.country],
      vacancy_type: "Remote",
    },
    { ...posting, uid: "expired", vacancy_type: "Office", is_expired: true },
    { ...posting, uid: "hidden", vacancy_type: "Hybrid", is_hidden: true },
    { ...posting, uid: "foreign", vacancy_type: "Office", country: [{ name: "Georgia" }] },
  ].map((job) => ({ ...job, seo: { url: `/en/vacancy/${job.uid}` } }));
  const additional = {
    ...posting,
    uid: "bltnext",
    vacancy_type: "Hybrid",
    seo: { url: "/en/vacancy/engineer-bltnext_en" },
  };
  const script = (data: unknown) =>
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
  const data = { props: { pageProps: { jobs: { jobs } } } };
  const calls: string[] = [];
  expect(sources.epam).toBe(collectEpam);
  const collected = await collectEpam(async (url) => {
    calls.push(url);
    if (url.endsWith("/jobs/kyrgyzstan")) return script(data);
    if (url.endsWith("&offset=0"))
      return JSON.stringify({ total: 3, results: [{ blt: "bltnext" }, { blt: "" }] });
    if (url.endsWith("&offset=2"))
      return JSON.stringify({ total: 3, results: [{ blt: "bltclosed" }] });
    if (url.endsWith("/sitemap.xml.gz")) {
      return `<urlset>
        <url><loc>https://careers.epam.com/en/vacancy/engineer-bltnext_en</loc></url>
        <url><loc>https://careers.epam.com/en/vacancy/engineer-bltclosed_en</loc></url>
        <url><loc>https://careers.epam.com/en/vacancy/engineer-bltforeign_en</loc></url>
      </urlset>`;
    }
    if (url.endsWith("/engineer-bltnext_en"))
      return script({ props: { pageProps: { job: additional } } });
    if (url.endsWith("/engineer-bltclosed_en"))
      return script({
        props: { pageProps: { job: { ...additional, uid: "bltclosed", is_expired: true } } },
      });
    throw new Error(`Unexpected URL: ${url}`);
  });
  expect(calls.filter((url) => url.includes("&offset="))).toHaveLength(2);
  expect(collected).toHaveLength(4);
  expect(collected[0]).toMatchObject({ city: "Bishkek", description: "" });
  expect(collected[2]?.location).toEqual({ kind: "countries", countries: ["KG", "KZ"] });

  const feedJobs = collected.map((job) => ({ ...job, skills: [] }));
  const filters: FeedFilters = {
    query: "",
    country: "KG",
    verdicts: [],
    seniority: [],
    sort: "new",
  };
  for (const format of ["office", "hybrid", "remote"] as const) {
    const feed = buildFeed(
      feedJobs,
      { country: "KG", skills: [] },
      { ...filters, formats: [format] },
    );
    const expected = format === "hybrid" ? ["epam:bltnext", "epam:hybrid"] : [`epam:${format}`];
    expect(feed.items.map(({ job }) => job.externalId).sort()).toEqual(expected);
  }
});
