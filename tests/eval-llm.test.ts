import { expect, test } from "vitest";
import { loadEvalRecords } from "@/evals/dataset";
import { buildMessages, parseModelReply } from "@/evals/llm";
import { runEval, runEvalWith } from "@/evals/run";

const reply = (body: object) => JSON.stringify(body);

const base = {
  skills: [],
  salary: null,
  level: [],
  location: { kind: "unknown", countries: [], regions: [] },
};

test("a valid reply becomes a program answer", () => {
  const answer = parseModelReply(
    reply({
      skills: [
        { name: "React", required: true },
        { name: "Python", required: false },
      ],
      salary: { min: 100000, max: 120000, currency: "USD", period: "annual" },
      level: ["Senior"],
      location: { kind: "countries", countries: ["US", "CA"], regions: [] },
    }),
  );
  expect(answer).toEqual({
    skills: [
      { name: "React", required: true },
      { name: "Python", required: false },
    ],
    salary: { min: 100000, max: 120000, currency: "USD", period: "annual" },
    level: ["Senior"],
    location: { kind: "countries", countries: ["CA", "US"] },
  });
});

test("a reply inside a markdown fence is accepted", () => {
  const answer = parseModelReply(`Here you go:\n\`\`\`json\n${reply(base)}\n\`\`\``);
  expect(answer).not.toBeNull();
});

test("skill spellings go through the catalog and unknown skills are dropped", () => {
  const answer = parseModelReply(
    reply({
      ...base,
      skills: [
        { name: "ReactJS", required: true },
        { name: "Teamwork", required: true },
        { name: "react", required: false },
      ],
    }),
  );
  expect(answer?.skills).toEqual([{ name: "React", required: true }]);
});

test("regions are expanded to countries and an empty list means unknown", () => {
  const eu = parseModelReply(
    reply({ ...base, location: { kind: "countries", countries: ["GB"], regions: ["EU"] } }),
  );
  expect(eu?.location.kind).toBe("countries");
  const codes = eu?.location.kind === "countries" ? eu.location.countries : [];
  expect(codes).toContain("DE");
  expect(codes).toContain("GB");
  expect(codes).not.toContain("US");

  const empty = parseModelReply(
    reply({ ...base, location: { kind: "countries", countries: [], regions: [] } }),
  );
  expect(empty?.location).toEqual({ kind: "unknown" });

  const world = parseModelReply(
    reply({ ...base, location: { kind: "worldwide", countries: [], regions: [] } }),
  );
  expect(world?.location).toEqual({ kind: "worldwide" });
});

test("country codes are upper-cased and invalid ones dropped", () => {
  const answer = parseModelReply(
    reply({
      ...base,
      location: { kind: "countries", countries: ["de", "XX", "USA"], regions: [] },
    }),
  );
  expect(answer?.location).toEqual({ kind: "countries", countries: ["DE"] });
});

test("levels outside the fixed list are dropped", () => {
  const answer = parseModelReply(reply({ ...base, level: ["Senior", "Rockstar", "Lead"] }));
  expect(answer?.level).toEqual(["Senior", "Lead"]);
});

test("a salary without any number is treated as none", () => {
  const answer = parseModelReply(
    reply({ ...base, salary: { min: null, max: null, currency: "USD", period: "annual" } }),
  );
  expect(answer?.salary).toBeNull();
});

test("broken replies give null", () => {
  expect(parseModelReply("")).toBeNull();
  expect(parseModelReply("not json at all")).toBeNull();
  expect(parseModelReply(reply({ skills: "React" }))).toBeNull();
  expect(parseModelReply(reply({ ...base, salary: { min: "a lot" } }))).toBeNull();
});

test("the prompt carries the vacancy and the allowed values", () => {
  const messages = buildMessages({
    title: "Senior React Developer",
    company: "Acme",
    description: "We need React and Go.",
    meta: { location: "Remote - EU" },
  });
  const text = messages.map((message) => message.content).join("\n");
  expect(text).toContain("Senior React Developer");
  expect(text).toContain("We need React and Go.");
  expect(text).toContain("Remote - EU");
  expect(text).toContain("TypeScript");
  expect(text).toContain("Principal");
  expect(messages[0]?.role).toBe("system");
});

test("a run with a custom answer counts broken answers as errors", () => {
  const records = loadEvalRecords();
  const rules = runEval(records, "work");
  expect(rules.broken).toBe(0);

  const same = runEvalWith(records, "work", (_record, rulesAnswer) => rulesAnswer);
  expect(same.summary).toEqual(rules.summary);
  expect(same.broken).toBe(0);

  const broken = runEvalWith(records, "work", () => null);
  expect(broken.broken).toBe(34);
  expect(broken.summary.jobs).toBe(34);
  expect(broken.summary.skillsRecall).toBe(0);
});
