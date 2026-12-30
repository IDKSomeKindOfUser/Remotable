import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { openDatabase } from "@/db/client";
import { buildFeed, type FeedItem, loadFeedJobs, withSendContacts } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";
import { templateLetter } from "@/letters/template";

const spam = "Please mention the word **Ocean** and tag Ab12+/= when applying.";
const email = "hr@example.com";
const telegram = "@example_hr";
const outside = "Send your CV to outside@example.com";

function job(id: string, description: string, source: Job["source"] = "remoteok"): Job {
  return {
    source,
    externalId: id,
    url: `https://example.com/${source}/${id}`,
    title: `Developer ${source} ${id}`,
    company: "Acme",
    description,
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  };
}

const postings = [
  job(
    "both",
    `Send your CV to ${email}\nTelegram: ${telegram}\nApply at https://example.com/apply`,
  ),
  job("email", `Build tools. ${spam} Send your CV to ${email}`),
  job("email", `Telegram: ${telegram}`, "himalayas"),
  job("url", "Apply at https://example.com/apply"),
  job("none", "Build tools.\nPlease mention the word **Sky** and tag Z9 when applying."),
  job("outside", outside),
];

let db: Awaited<ReturnType<typeof openDatabase>>;
let feed: FeedItem[];

beforeAll(async () => {
  db = await openDatabase();
  await saveJobs(db, postings);
  feed = buildFeed(
    await loadFeedJobs(db),
    { country: "KG", skills: [] },
    { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" },
  ).items;
});

afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => db.$client.close());

function item(id: string, source: Job["source"] = "remoteok"): FeedItem {
  const row = feed.find(({ job }) => job.externalId === id && job.source === source);
  if (!row) throw new Error(`Missing fixture ${source}/${id}`);
  return structuredClone(row);
}

test("adds only direct contacts, preserving order, fields and the description-free input", async () => {
  const items = [
    item("url"),
    item("both"),
    item("none"),
    item("email", "himalayas"),
    item("email"),
  ];
  const original = structuredClone(items);
  const result = await withSendContacts(db, items);
  expect(items).toStrictEqual(original);
  expect(result).toStrictEqual([
    original[0],
    { ...original[1], send: { email, telegram } },
    original[2],
    { ...original[3], send: { email: null, telegram } },
    { ...original[4], send: { email, telegram: null, spam } },
  ]);
  const letter = { title: "Developer", company: "Acme", matched: [], missingRequired: [] };
  const description = result[4]?.send?.spam;
  expect(templateLetter({ ...letter, description })).toBe(
    templateLetter({ ...letter, description: postings[1]?.description }),
  );
  expect(templateLetter({ ...letter, description })).toMatch(/P\.S\. Ocean #Ab12\+\/=\s*$/);
});

test("main Telegram wins over a variant with email and a spam sentence", async () => {
  const card = { ...item("email", "himalayas"), variants: [item("email")] };
  const original = structuredClone(card);
  expect(await withSendContacts(db, [card])).toStrictEqual([
    { ...original, send: { email: null, telegram } },
  ]);
  expect(card).toStrictEqual(original);
});

test("uses the first contactable variant and its spam sentence, skipping URL-only rows", async () => {
  const card = { ...item("none"), variants: [item("url"), item("email"), item("both")] };
  const original = structuredClone(card);
  expect(await withSendContacts(db, [card])).toStrictEqual([
    { ...original, send: { email, telegram: null, spam } },
  ]);
  expect(card).toStrictEqual(original);
});

test("omits send when the whole group lacks direct contacts", async () => {
  const card = { ...item("url"), variants: [item("none")] };
  const original = structuredClone(card);
  expect(await withSendContacts(db, [card])).toStrictEqual([original]);
  expect(card).toStrictEqual(original);
});

test("reads descriptions only for the requested rows, including variants", async () => {
  const query = vi.spyOn(db.$client, "query");
  const card = { ...item("url"), variants: [item("email")] };
  const result = await withSendContacts(db, [card]);
  expect(result[0]?.send).toStrictEqual({ email, telegram: null, spam });
  const responses = await Promise.all(query.mock.results.map(({ value }) => value));
  const rows = responses.flatMap(({ rows }) => rows);
  expect(JSON.stringify(rows)).not.toContain(outside);
  expect(JSON.stringify(rows)).not.toContain(telegram);
});

test("empty input makes no database query", async () => {
  const query = vi.spyOn(db.$client, "query");
  expect(await withSendContacts(db, [])).toStrictEqual([]);
  expect(query).not.toHaveBeenCalled();
});

test("a failed description query leaves the feed intact", async () => {
  const items = [item("both"), item("email")];
  const original = structuredClone(items);
  const query = vi.spyOn(db.$client, "query").mockRejectedValue(new Error("Database unavailable"));
  expect(await withSendContacts(db, items)).toStrictEqual(original);
  expect(query).toHaveBeenCalled();
  expect(items).toStrictEqual(original);
});
