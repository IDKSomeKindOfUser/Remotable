import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSession } from "@/account/session";
import { POST } from "@/app/marks/route";
import { closeDatabase, openDatabase } from "@/db/client";
import { jobMarks, users } from "@/db/schema";
import { OPS_MAX } from "@/marks/merge";

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  database: vi.fn(),
  get: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.get }) }));
vi.mock("@/account/settings", () => ({ accountSettings: mocks.settings }));
vi.mock("@/db/client", async (original) => ({
  ...(await original<typeof import("@/db/client")>()),
  sharedDatabase: mocks.database,
}));

const now = new Date("2026-12-30T12:00:00.789Z");
const mark = {
  keys: ["wwr:1"],
  kind: "hidden",
  at: now.getTime() - 10,
  title: "Engineer",
  company: "Example",
  url: "https://example.org/job",
};
const op = { time: now.getTime(), keys: mark.keys, mark };
let db: Awaited<ReturnType<typeof openDatabase>>;
let owner: string;

beforeEach(async () => {
  vi.resetAllMocks();
  db = await openDatabase();
  const [user] = await db.insert(users).values({ githubId: 101, login: "alice" }).returning();
  if (!user) throw new Error("Missing test user");
  owner = String(user.id);
  const { token } = await createSession(db, user.id, now);
  mocks.get.mockImplementation((name: string) =>
    name === "remotable_session" ? { value: token } : undefined,
  );
  mocks.settings.mockReturnValue({});
  mocks.database.mockResolvedValue(db);
  vi.setSystemTime(now);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await closeDatabase(db);
});

async function post(status: number, body: unknown, headers: Record<string, string> = {}) {
  const response = await POST(
    new Request("https://example.org/marks", {
      method: "POST",
      headers: { Host: "example.org", "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response;
}

it("saves a full batch from the same host and fetches it without Origin", async () => {
  const ops = Array.from({ length: OPS_MAX }, () => op);
  const expected = { marks: [{ ...mark, changed: op.time }] };
  const response = await post(
    200,
    { owner, ops },
    {
      Origin: "https://example.org",
      "Content-Type": "application/json; charset=utf-8",
    },
  );
  expect(await response.json()).toEqual(expected);
  expect(await (await post(200, { owner, ops: [] })).json()).toEqual(expected);
  expect(mocks.get).toHaveBeenCalledWith("remotable_session");
});

it("rejects malformed bodies and whole invalid batches before saving anything", async () => {
  const bad = { ...op, mark: { ...mark, keys: ["wwr:2"] } };
  const bodies = [
    "{",
    null,
    [],
    {},
    { ops: [op] },
    { owner: Number(owner), ops: [op] },
    { owner },
    { owner, ops: op },
    { owner, ops: [op, bad] },
    { owner, ops: [null, op] },
    { owner, ops: Array.from({ length: OPS_MAX + 1 }, () => op) },
  ];
  for (const body of bodies) {
    await post(400, body);
    expect(await db.select().from(jobMarks)).toEqual([]);
  }
});

it("returns 401 for an absent session, a wrong owner or disabled accounts", async () => {
  await post(401, { owner: "999", ops: [op] });
  mocks.get.mockReturnValueOnce(undefined);
  await post(401, { owner, ops: [op] });
  mocks.settings.mockReturnValue(null);
  await post(401, { owner, ops: [op] });
  expect(await db.select().from(jobMarks)).toEqual([]);
});

it.each<Record<string, string>>([
  { Origin: "https://other.example.org" },
  { Origin: "https://example.org:8443" },
  { "Content-Type": "text/plain" },
  { "Content-Type": "application/jsonp" },
  { "Content-Type": "" },
])("returns 403 for forbidden headers %j", async (headers) => {
  await post(403, { owner, ops: [op] }, headers);
  expect(await db.select().from(jobMarks)).toEqual([]);
});

it.each([
  "connection",
  "missing table",
])("logs a database failure and returns 503: %s", async (failure) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  if (failure === "connection") {
    mocks.database.mockRejectedValue(new Error("Database unavailable"));
  } else {
    await db.execute(sql`drop table job_marks`);
  }
  await post(503, { owner, ops: [op] });
  expect(log).toHaveBeenCalled();
});
