import { expect, test } from "vitest";
import { loadEvalRecords } from "@/evals/dataset";
import { parseRaw } from "@/sources/parse-raw";

// The eval set keeps every posting as the source returned it. Parsing that
// raw item without network must give back the text the labelers read.

const records = loadEvalRecords();

test("the set has 50 postings, 34 work and 16 holdout, with unique ids", () => {
  expect(records).toHaveLength(50);
  expect(records.filter((record) => record.part === "work")).toHaveLength(34);
  expect(records.filter((record) => record.part === "holdout")).toHaveLength(16);
  expect(new Set(records.map((record) => record.id)).size).toBe(50);
});

test("every record of the set parses from its raw item", () => {
  for (const record of records) {
    const job = parseRaw(record.source, record.raw);
    expect(job, record.id).not.toBeNull();
  }
});

test("the parsed text matches the text in the record", () => {
  for (const record of records) {
    const job = parseRaw(record.source, record.raw);
    expect(job?.title, `${record.id} title`).toBe(record.input.title);
    expect(job?.company, `${record.id} company`).toBe(record.input.company);
    expect(job?.description, `${record.id} description`).toBe(record.input.description);
    expect(job?.source, `${record.id} source`).toBe(record.source);
  }
});

test("an unknown source is an error, not a silent skip", () => {
  expect(() => parseRaw("nowhere", {})).toThrow();
});
