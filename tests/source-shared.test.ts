import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Job } from "@/jobs/job";
import {
  collectPages,
  expiresInWeek,
  locationFromCountries,
  parseItems,
  positive,
} from "@/sources/shared";

const schema = z.object({ title: z.string() });
const toJob = ({ title }: { title: string }) => ({ title }) as Job;

afterEach(() => {
  vi.useRealTimers();
});

describe("expiresInWeek", () => {
  it("counts seven days from now", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    expect(expiresInWeek()).toEqual(new Date("2026-01-08T00:00:00Z"));
  });

  it("counts seven days from a given date", () => {
    expect(expiresInWeek(new Date("2026-03-01T12:00:00Z"))).toEqual(
      new Date("2026-03-08T12:00:00Z"),
    );
  });
});

describe("locationFromCountries", () => {
  it("lists the countries", () => {
    expect(locationFromCountries(["DE", "KG"])).toEqual({
      kind: "countries",
      countries: ["DE", "KG"],
    });
  });

  it("is unknown without countries", () => {
    expect(locationFromCountries([])).toEqual({ kind: "unknown" });
  });
});

describe("positive", () => {
  it("keeps only numbers above zero", () => {
    expect([positive(5), positive(0), positive(-1), positive(null), positive(undefined)]).toEqual([
      5,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("parseItems", () => {
  it("returns the valid items and skips the broken ones", () => {
    expect(parseItems([{ title: "A" }, { title: 1 }], schema, "Board")).toEqual([{ title: "A" }]);
  });

  it("throws when no item is valid", () => {
    expect(() => parseItems([{ title: 1 }], schema, "Board")).toThrow(
      "Board changed its job format",
    );
  });

  it("accepts an empty list unless items are required", () => {
    expect(parseItems([], schema, "Board")).toEqual([]);
    expect(() => parseItems([], schema, "Board", { requireItems: true })).toThrow(
      "Board changed its job format",
    );
  });
});

describe("collectPages", () => {
  const pages: Record<string, unknown> = {
    "https://x/1": { list: [{ title: "keep" }, { title: "drop" }], done: false },
    "https://x/2": { list: [{ title: "keep 2" }], done: true },
    "https://x/3": { list: [{ title: "never" }], done: true },
  };

  it("walks the pages until one is the last and keeps the matching items", async () => {
    const asked: string[] = [];
    const jobs = await collectPages(
      async (url) => {
        asked.push(url);
        return JSON.stringify(pages[url]);
      },
      {
        name: "Board",
        schema,
        urls: Object.keys(pages),
        page: (json) => {
          const { list, done } = json as { list: unknown[]; done: boolean };
          return { items: list, done };
        },
        keep: ({ title }) => title !== "drop",
        toJob,
      },
    );

    expect(asked).toEqual(["https://x/1", "https://x/2"]);
    expect(jobs.map((job) => job.title)).toEqual(["keep", "keep 2"]);
  });
});
