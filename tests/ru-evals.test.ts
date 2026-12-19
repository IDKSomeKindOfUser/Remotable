import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { checkThresholds, loadEvalConfig } from "@/evals/config";
import { loadEvalRecords } from "@/evals/dataset";
import { type ExpectedAnswer, type ProgramAnswer, scoreJob, summarize } from "@/evals/metrics";
import { runEval } from "@/evals/run";
import dataset from "../evals/jobs-ru.json";

vi.mock("node:fs", { spy: true });

const datasetPath = "evals/jobs-ru.json";

const expected: ExpectedAnswer = {
  skills: { required: [], preferred: [], outsideCatalog: [] },
  salary: null,
  level: [],
  location: { kind: "unknown", countries: [], regions: [] },
  usOnly: false,
};

const got: ProgramAnswer = {
  skills: [],
  salary: null,
  level: [],
  location: { kind: "unknown" },
};

test("15.3 rule 9: loads all 17 records and preserves work-format and city labels on work records", () => {
  const records = loadEvalRecords(datasetPath);
  expect(records).toHaveLength(17);
  const work = records.filter((record) => record.part === "work");
  expect(work).toHaveLength(12);
  const labeledWork = dataset.jobs.filter((record) => record.part === "work");
  expect(work.map(({ id, expected }) => [id, expected.workFormat, expected.city])).toEqual(
    labeledWork.map(({ id, expected }) => [id, expected.workFormat, expected.city]),
  );
});

test.each([
  [{}, {}, true],
  [{ workFormat: "remote", city: null }, {}, true],
  [{}, { workFormat: "remote", city: null }, true],
  [{ workFormat: "hybrid", city: "Москва" }, { workFormat: "hybrid", city: "Москва" }, true],
  [{ workFormat: "hybrid", city: "Москва" }, { workFormat: "office", city: "Москва" }, false],
  [{ workFormat: "hybrid", city: "Москва" }, { workFormat: "hybrid", city: "Казань" }, false],
  [{ workFormat: "office", city: "Москва" }, { workFormat: "office" }, false],
  [{ workFormat: "unknown", city: null }, {}, false],
] as const)("15.3 rule 9: comparing %j with %j gives format.exact = %s", (labels, answer, exact) => {
  expect(scoreJob({ ...expected, ...labels }, { ...got, ...answer })).toHaveProperty(
    "format.exact",
    exact,
  );
});

test("15.3 rule 9: summarize counts the fraction of jobs matching both format and city", () => {
  const office = { ...expected, workFormat: "office" as const, city: "Минск" };
  const scores = [scoreJob(expected, got), scoreJob(office, got)];
  expect(summarize(scores)).toHaveProperty("formatExact", 0.5);
});

test("15.3 rule 9: runEval carries parsed format and city into the score", () => {
  const records = loadEvalRecords(datasetPath).filter(
    ({ part, id }) => part === "work" && id === "telegram-ru-11",
  );
  expect(runEval(records, "work").summary).toMatchObject({ jobs: 1, formatExact: 1 });
});

test("15.3 rule 9: loadEvalConfig retains an independent ru min/max section", () => {
  const input = {
    min: { formatExact: 0.95 },
    max: { salaryInvented: 1 },
    ru: { min: { formatExact: 0.9 }, max: { salaryInvented: 0 } },
  };
  const read = vi.mocked(readFileSync).mockReturnValueOnce(JSON.stringify(input));
  try {
    expect(loadEvalConfig("evals/test-config-ru.json")).toEqual(input);
  } finally {
    read.mockRestore();
  }
});

test("15.3 rule 9: checkThresholds reports formatExact below the ru minimum", () => {
  const summary = { ...summarize([scoreJob(expected, got)]), formatExact: 0.5 };
  const config = { ru: { min: { formatExact: 0.9, salaryExact: 0.9 }, max: {} } };
  expect(checkThresholds(summary, config.ru)).toEqual([
    "formatExact is 0.5, below the minimum 0.9",
  ]);
});
