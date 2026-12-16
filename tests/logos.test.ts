import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { openDatabase } from "@/db/client";
import { brandColor } from "@/jobs/brand-color";
import { loadFeedJobs } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { updateLogoColors } from "@/jobs/logo-colors";
import { saveJobs } from "@/jobs/store";
import { collectAshby, collectGreenhouse, collectLever } from "@/sources/company-sites";
import { collectRemoteOk } from "@/sources/remoteok";
import { collectWwr } from "@/sources/wwr";

const fixture = (name: string) =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

// --- Logos from the sources ---

test("WWR: a job without a logo in the feed has none", async () => {
  const wwr = fixture("wwr.rss");
  const found = await collectWwr(async () => wwr);
  const tilt = found.find((job) => job.company === "Tilt");

  expect(tilt).toBeDefined();
  expect(tilt?.logo).toBeUndefined();
});

test("Remote OK: the company logo is taken when the feed has one, an empty one is ignored", async () => {
  const feed = JSON.parse(fixture("remoteok.json")) as Record<string, unknown>[];
  const withLogo = feed.map((job) =>
    job.company === "Climavision"
      ? { ...job, company_logo: "https://remoteok.com/assets/img/jobs/climavision.png" }
      : job,
  );
  const found = await collectRemoteOk(async () => JSON.stringify(withLogo));

  expect(found.find((job) => job.company === "Climavision")?.logo).toBe(
    "https://remoteok.com/assets/img/jobs/climavision.png",
  );
  expect(found.find((job) => job.company === "Intermedia")?.logo).toBeUndefined();
});

test("Remote OK: the plain logo field is used when the company logo is empty", async () => {
  const feed = JSON.parse(fixture("remoteok.json")) as Record<string, unknown>[];
  const withLogo = feed.map((job) =>
    job.company === "Climavision"
      ? { ...job, logo: "https://remoteok.com/assets/img/jobs/climavision-logo.png" }
      : job,
  );
  const found = await collectRemoteOk(async () => JSON.stringify(withLogo));

  expect(found.find((job) => job.company === "Climavision")?.logo).toBe(
    "https://remoteok.com/assets/img/jobs/climavision-logo.png",
  );
});

test("company sites: a board with a domain gives every job a logo from that domain", async () => {
  const favicon = "https://www.google.com/s2/favicons?domain=example.com&sz=128";
  const greenhouse = await collectGreenhouse(
    async () => fixture("greenhouse.json"),
    [{ token: "gitlab", name: "GitLab", domain: "example.com" }],
  );
  const lever = await collectLever(
    async () => fixture("lever.json"),
    [{ token: "ro", name: "Ro", domain: "example.com" }],
  );
  const ashby = await collectAshby(
    async () => fixture("ashby.json"),
    [{ token: "Ashby", name: "Ashby", domain: "example.com" }],
  );
  const found = [...greenhouse, ...lever, ...ashby];

  expect(greenhouse.length).toBeGreaterThan(0);
  expect(lever.length).toBeGreaterThan(0);
  expect(ashby.length).toBeGreaterThan(0);
  expect(found.every((job) => job.logo === favicon)).toBe(true);
});

test("company sites: a board without a domain gives no logo", async () => {
  const found = await collectGreenhouse(
    async () => fixture("greenhouse.json"),
    [{ token: "gitlab", name: "GitLab" }],
  );

  expect(found.length).toBeGreaterThan(0);
  expect(found.every((job) => job.logo === undefined)).toBe(true);
});

// --- The company colour from the logo pixels ---

type Rgba = [number, number, number, number];

/** RGBA bytes: each part repeats one pixel the given number of times. */
function pixels(...parts: [Rgba, number][]): Uint8Array {
  const bytes: number[] = [];
  for (const [pixel, count] of parts) {
    for (let i = 0; i < count; i++) bytes.push(...pixel);
  }
  return new Uint8Array(bytes);
}

const WHITE: Rgba = [255, 255, 255, 255];
const BLACK: Rgba = [0, 0, 0, 255];
const GREY: Rgba = [128, 128, 128, 255];
const RED: Rgba = [220, 40, 40, 255];
const BLUE: Rgba = [30, 90, 200, 255];
const CLEAR_GREEN: Rgba = [20, 200, 20, 0];

test("a one-colour logo gives that colour as #rrggbb", () => {
  expect(brandColor(pixels([RED, 100]))).toBe("#dc2828");
});

test("white, black and grey do not count, the coloured part wins", () => {
  expect(brandColor(pixels([WHITE, 60], [BLACK, 15], [GREY, 15], [BLUE, 10]))).toBe("#1e5ac8");
});

test("transparent pixels do not count, whatever their colour", () => {
  expect(brandColor(pixels([CLEAR_GREEN, 90], [BLUE, 10]))).toBe("#1e5ac8");
});

test("the most common colour wins", () => {
  expect(brandColor(pixels([RED, 40], [BLUE, 60]))).toBe("#1e5ac8");
});

test("shades of one colour are averaged", () => {
  expect(brandColor(pixels([[200, 40, 40, 255], 50], [[210, 50, 50, 255], 50]))).toBe("#cd2d2d");
});

test("a black, white or grey logo has no colour", () => {
  expect(brandColor(pixels([WHITE, 50], [BLACK, 40], [GREY, 10]))).toBeNull();
});

test("a few coloured pixels are not enough", () => {
  expect(brandColor(pixels([WHITE, 98], [RED, 2]))).toBeNull();
});

test("a fully transparent or empty image has no colour", () => {
  expect(brandColor(pixels([CLEAR_GREEN, 10]))).toBeNull();
  expect(brandColor(new Uint8Array())).toBeNull();
});

// --- Logos and colours in the database ---

function job(id: string, logo?: string): Job {
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: `Developer ${id}`,
    company: `Company ${id}`,
    description: "",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2099-01-01T00:00:00Z"),
    ...(logo ? { logo } : {}),
  };
}

const LOGO_A = "https://logos.example/a.png";
const LOGO_B = "https://logos.example/b.png";

async function feedById(db: Awaited<ReturnType<typeof openDatabase>>) {
  const feed = await loadFeedJobs(db);
  return new Map(feed.map((item) => [item.externalId, item]));
}

test("the feed shows each job's logo and its company colour", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A), job("b", LOGO_B), job("c")]);

  await updateLogoColors(db, async (url) => (url === LOGO_A ? "#dc2828" : null));
  const feed = await feedById(db);

  expect(feed.get("a")?.logo).toBe(LOGO_A);
  expect(feed.get("a")?.brandColor).toBe("#dc2828");
  expect(feed.get("b")?.logo).toBe(LOGO_B);
  expect(feed.get("b")?.brandColor).toBeUndefined();
  expect(feed.get("c")?.logo).toBeUndefined();
  expect(feed.get("c")?.brandColor).toBeUndefined();
});

test("a job saved again with a new logo shows the new one", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A)]);
  await saveJobs(db, [job("a", LOGO_B)]);

  expect((await feedById(db)).get("a")?.logo).toBe(LOGO_B);
});

test("each logo is read once, later runs read only new logos", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A), job("a2", LOGO_A), job("b", LOGO_B)]);
  const read: string[] = [];
  const reader = async (url: string) => {
    read.push(url);
    return "#1e5ac8";
  };

  await updateLogoColors(db, reader);
  expect(read.sort()).toEqual([LOGO_A, LOGO_B]);

  read.length = 0;
  await updateLogoColors(db, reader);
  expect(read).toEqual([]);

  await saveJobs(db, [job("c", "https://logos.example/c.png")]);
  await updateLogoColors(db, reader);
  expect(read).toEqual(["https://logos.example/c.png"]);
});

test("a logo without a colour is remembered and not read again", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A)]);
  let reads = 0;
  const reader = async () => {
    reads++;
    return null;
  };

  await updateLogoColors(db, reader);
  await updateLogoColors(db, reader);

  expect(reads).toBe(1);
});

test("one run reads no more logos than the limit, the rest wait for the next run", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A), job("b", LOGO_B)]);
  const read: string[] = [];
  const reader = async (url: string) => {
    read.push(url);
    return "#1e5ac8";
  };

  await updateLogoColors(db, reader, { limit: 1 });
  expect(read).toHaveLength(1);

  await updateLogoColors(db, reader, { limit: 1 });
  expect(read.sort()).toEqual([LOGO_A, LOGO_B]);
});

test("a logo that fails to load does not stop the others and is tried again next run", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A), job("b", LOGO_B)]);
  const read: string[] = [];
  let failing = true;
  const reader = async (url: string) => {
    read.push(url);
    if (url === LOGO_A && failing) throw new Error("timeout");
    return "#1e5ac8";
  };

  await updateLogoColors(db, reader);
  expect((await feedById(db)).get("b")?.brandColor).toBe("#1e5ac8");
  expect((await feedById(db)).get("a")?.brandColor).toBeUndefined();

  read.length = 0;
  failing = false;
  await updateLogoColors(db, reader);
  expect(read).toEqual([LOGO_A]);
  expect((await feedById(db)).get("a")?.brandColor).toBe("#1e5ac8");
});

test("the run reports how many logos were tried and how many failed", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job("a", LOGO_A), job("b", LOGO_B)]);
  const reader = async (url: string) => {
    if (url === LOGO_A) throw new Error("timeout");
    return "#1e5ac8";
  };

  expect(await updateLogoColors(db, reader)).toEqual({ tried: 2, failed: 1 });
});
