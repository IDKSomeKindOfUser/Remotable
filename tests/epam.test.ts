import { afterEach, expect, test, vi } from "vitest";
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

const origin = "https://careers.epam.com";

afterEach(() => {
  vi.restoreAllMocks();
});

const script = (data: unknown) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;

function listingJob(uid: string) {
  return {
    uid,
    name: "Senior Python Engineer",
    country: [{ name: "Kyrgyzstan" }],
    created_at: "2026-11-20T10:05:19.577Z",
    is_expired: false,
    is_hidden: false,
    vacancy_type: "Remote",
    seo: { url: `/en/vacancy/${uid}` },
  };
}

function vacancyJob(uid: string) {
  return { ...listingJob(uid), seo: { url: `/en/vacancy/engineer-${uid}_en` } };
}

function pageIds(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `bltpage${String(index + 1).padStart(2, "0")}`,
  );
}

function detailPage(job: unknown): string {
  return script({ props: { pageProps: { job } } });
}

function sitemap(ids: string[]): string {
  return `<urlset>${ids
    .map((id) => `<url><loc>${origin}/en/vacancy/engineer-${id}_en</loc></url>`)
    .join("")}</urlset>`;
}

function epamSource(options: {
  listing: unknown[];
  ids: string[];
  vacancy: (id: string) => string | Promise<string>;
}) {
  const calls: string[] = [];
  const fetchText = async (url: string): Promise<string> => {
    calls.push(url);
    if (url.endsWith("/jobs/kyrgyzstan")) {
      return script({ props: { pageProps: { jobs: { jobs: options.listing } } } });
    }
    if (url.includes("/jobs?country=Kyrgyzstan")) {
      return JSON.stringify({
        total: options.ids.length,
        results: options.ids.map((blt) => ({ blt })),
      });
    }
    if (url.endsWith("/sitemap.xml.gz")) return sitemap(options.ids);
    const id = /\/engineer-(blt[a-z0-9]+)_en$/.exec(url)?.[1];
    if (id) return options.vacancy(id);
    throw new Error(`Unexpected URL: ${url}`);
  };
  const vacancyCalls = () => calls.filter((url) => url.includes("/en/vacancy/engineer-"));
  return { fetchText, vacancyCalls };
}

function spyConsole() {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  return { log, warn };
}

test("skips failed EPAM vacancy pages and keeps good ones", async () => {
  const { log } = spyConsole();
  const ids = [
    "bltgood01",
    "bltmissing",
    "bltbadjson",
    "bltgood02",
    "bltnojob",
    "blterror500",
    "bltnetwork",
  ];
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting")],
    ids,
    vacancy: (id) => {
      if (id === "bltgood01" || id === "bltgood02") return detailPage(vacancyJob(id));
      if (id === "bltmissing") return "<html><body>No data</body></html>";
      if (id === "bltbadjson")
        return `<script id="__NEXT_DATA__" type="application/json">{broken</script>`;
      if (id === "bltnojob") return script({ props: { pageProps: { other: {} } } });
      if (id === "blterror500") throw new Error(`500 from ${origin}/en/vacancy/engineer-${id}_en`);
      if (id === "bltnetwork") throw new Error("fetch failed");
      throw new Error(`Unexpected page: ${id}`);
    },
  });
  const collected = await collectEpam(fetchText);
  expect(vacancyCalls()).toHaveLength(7);
  expect(collected.map((job) => job.externalId)).toEqual([
    "epam:bltlisting",
    "epam:bltgood01",
    "epam:bltgood02",
  ]);
  expect(log.mock.calls).toEqual([["::warning title=EPAM::5 of 7 vacancy pages failed"]]);
});

test("EPAM 404 and 410 vacancy pages are closed, not failures, and reset the failure streak", async () => {
  const { log } = spyConsole();
  const ids = [
    "bltfail01",
    "bltfail02",
    "bltfail03",
    "bltfail04",
    "bltclosed404",
    "bltfail05",
    "bltfail06",
    "bltfail07",
    "bltclosed410",
    "bltfail08",
    "bltfail09",
    "bltfail10",
  ];
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting")],
    ids,
    vacancy: (id) => {
      if (id === "bltclosed404") throw new Error(`404 from ${origin}/en/vacancy/engineer-${id}_en`);
      if (id === "bltclosed410") throw new Error(`410 from ${origin}/en/vacancy/engineer-${id}_en`);
      throw new Error(`500 from ${origin}/en/vacancy/engineer-${id}_en`);
    },
  });
  const collected = await collectEpam(fetchText);
  expect(vacancyCalls()).toHaveLength(12);
  expect(collected.map((job) => job.externalId)).toEqual(["epam:bltlisting"]);
  expect(log.mock.calls).toEqual([["::warning title=EPAM::10 of 12 vacancy pages failed"]]);
});

test("skips EPAM expired, hidden and mismatched-uid pages without failing or warning", async () => {
  const { log } = spyConsole();
  const ids = ["bltexpired", "blthidden", "bltmismatch"];
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting")],
    ids,
    vacancy: (id) => {
      if (id === "bltexpired") return detailPage({ ...vacancyJob(id), is_expired: true });
      if (id === "blthidden") return detailPage({ ...vacancyJob(id), is_hidden: true });
      if (id === "bltmismatch") return detailPage(vacancyJob("bltother"));
      throw new Error(`Unexpected page: ${id}`);
    },
  });
  const collected = await collectEpam(fetchText);
  expect(vacancyCalls()).toHaveLength(3);
  expect(collected.map((job) => job.externalId)).toEqual(["epam:bltlisting"]);
  expect(log).not.toHaveBeenCalled();
});

test("stops EPAM vacancy page batches after five failures in a row", async () => {
  const { log } = spyConsole();
  const ids = pageIds(12);
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting")],
    ids,
    vacancy: (id) => {
      throw new Error(`500 from ${origin}/en/vacancy/engineer-${id}_en`);
    },
  });
  const collected = await collectEpam(fetchText);
  const requested = vacancyCalls().length;
  expect(requested).toBeGreaterThanOrEqual(5);
  expect(requested).toBeLessThanOrEqual(6);
  expect(collected.map((job) => job.externalId)).toEqual(["epam:bltlisting"]);
  expect(log.mock.calls).toEqual([
    [`::warning title=EPAM::${requested} of ${requested} vacancy pages failed`],
  ]);
});

test("keeps EPAM jobs read before five failures in a row stop collection", async () => {
  const { log } = spyConsole();
  const first = "bltpage01";
  const second = "bltpage02";
  const ids = pageIds(12);
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting")],
    ids,
    vacancy: (id) => {
      if (id === first || id === second) return detailPage(vacancyJob(id));
      throw new Error(`500 from ${origin}/en/vacancy/engineer-${id}_en`);
    },
  });
  const collected = await collectEpam(fetchText);
  const requested = vacancyCalls().length;
  expect(requested).toBeGreaterThanOrEqual(7);
  expect(requested).toBeLessThan(12);
  expect(collected.map((job) => job.externalId)).toEqual([
    "epam:bltlisting",
    `epam:${first}`,
    `epam:${second}`,
  ]);
  expect(log.mock.calls).toEqual([
    [`::warning title=EPAM::${requested - 2} of ${requested} vacancy pages failed`],
  ]);
});

test("does not stop EPAM collection when failures are separated by good pages", async () => {
  const { log } = spyConsole();
  const ids = pageIds(12);
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting")],
    ids,
    vacancy: (id) => {
      const index = ids.indexOf(id);
      if (index % 2 === 0) return detailPage(vacancyJob(id));
      throw new Error(`500 from ${origin}/en/vacancy/engineer-${id}_en`);
    },
  });
  const collected = await collectEpam(fetchText);
  expect(vacancyCalls()).toHaveLength(12);
  const goodIds = ids.filter((_, index) => index % 2 === 0);
  expect(collected.map((job) => job.externalId)).toEqual([
    "epam:bltlisting",
    ...goodIds.map((id) => `epam:${id}`),
  ]);
  expect(log.mock.calls).toEqual([["::warning title=EPAM::6 of 12 vacancy pages failed"]]);
});

test("returns listing jobs when every EPAM vacancy page fails", async () => {
  const { log } = spyConsole();
  const ids = pageIds(4);
  const { fetchText, vacancyCalls } = epamSource({
    listing: [listingJob("bltlisting1"), listingJob("bltlisting2")],
    ids,
    vacancy: () => "<html>Broken</html>",
  });
  const collected = await collectEpam(fetchText);
  expect(vacancyCalls()).toHaveLength(4);
  expect(collected.map((job) => job.externalId)).toEqual(["epam:bltlisting1", "epam:bltlisting2"]);
  expect(log.mock.calls).toEqual([["::warning title=EPAM::4 of 4 vacancy pages failed"]]);
});
