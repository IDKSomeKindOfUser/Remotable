import { expect, test } from "vitest";
import { resumeHints } from "@/resume/hints";

const react = { name: "React", required: true };
const empty = { raise: [], once: [], unmentioned: [], absent: [] };

test("returns null for an empty or whitespace-only resume or an empty job skill list", () => {
  expect(resumeHints("", [react], [])).toBeNull();
  expect(resumeHints(" \t\n\r ", [react], ["React"])).toBeNull();
  expect(resumeHints("Built a React dashboard.", [], ["React"])).toBeNull();
});

test("counts repeated spellings and aliases on one line and across lines", () => {
  const job = [react, { name: "Python", required: true }, { name: "Docker", required: false }];
  const resume = "React and ReactJS. Python, Python.\nDocker\nDocker";

  expect(resumeHints(resume, job, ["ReactJS", "Python"])).toEqual(empty);
});

test("matches whole skills, prefers longer overlaps and ignores American Express", () => {
  const javascript = { name: "JavaScript", required: true };
  const native = { name: "React Native", required: true };
  const java = { name: "Java", required: true };
  const express = { name: "Express", required: true };
  const job = [javascript, java, react, native, express];

  expect(resumeHints("JavaScript and React Native for American Express.", job, [])).toEqual({
    ...empty,
    once: [javascript, native],
    absent: [java, react, express],
  });
});

test("respects case for short spellings and matches longer names case-insensitively", () => {
  const javascript = { name: "JavaScript", required: true };
  const typescript = { name: "TypeScript", required: true };
  const go = { name: "Go", required: true };
  const sql = { name: "SQL", required: true };
  const job = [javascript, typescript, go, sql, react];

  expect(resumeHints("js, TS, ts, go, sql, react", job, [])).toEqual({
    ...empty,
    once: [typescript, react],
    absent: [javascript, go, sql],
  });
});

test("orders each list by requirement then job order and ignores skills outside the job", () => {
  const docker = { name: "Docker", required: false };
  const python = { name: "Python", required: true };
  const git = { name: "Git", required: false };
  const postgres = { name: "PostgreSQL", required: false };
  const node = { name: "Node.js", required: true };
  const kubernetes = { name: "Kubernetes", required: true };
  const vue = { name: "Vue.js", required: false };
  const rust = { name: "Rust", required: false };
  const java = { name: "Java", required: true };
  const go = { name: "Go", required: true };
  const ruby = { name: "Ruby", required: false };
  const job = [git, vue, ruby, react, node, go, docker, postgres, rust, python, kubernetes, java];
  const resume = "React, Git, Python, Docker and SQL";
  const userSkills = ["k8s", " VUE ", "node_js", "POSTGRES", "ReactJS", "SQL", "PHP"];

  expect(resumeHints(resume, job, userSkills)).toEqual({
    raise: [],
    once: [react, python, git, docker],
    unmentioned: [node, kubernetes, vue, postgres],
    absent: [go, java, ruby, rust],
  });
});

test.each([
  { length: 599, start: 200, raise: [] },
  { length: 600, start: 199, raise: [] },
  { length: 600, start: 200, raise: [react] },
  { length: 601, start: 200, raise: [] },
  { length: 601, start: 201, raise: [react] },
])("trimmed length $length and first mention at index $start", ({ length, start, raise }) => {
  const prefix = "Project notes\n".padEnd(start);
  const resume = `${prefix}React and ReactJS`.padEnd(length, ".");

  expect(resumeHints(`  ${resume}\n  `, [react], ["ReactJS"])).toEqual({ ...empty, raise });
});

test("uses the first mention and keeps low single mentions in once for both requirements", () => {
  const python = { name: "Python", required: true };
  const docker = { name: "Docker", required: false };
  const git = { name: "Git", required: false };
  const prefix = "React\n".padEnd(300);
  const resume = `${prefix}React, Python, Docker, Git, Git`.padEnd(600, ".");

  expect(resumeHints(resume, [docker, git, react, python], ["React", "Docker"])).toEqual({
    ...empty,
    once: [python, docker],
  });
});

test("keeps job order in raise and counts catalog aliases in Russian text", () => {
  const javascript = { name: "JavaScript", required: true };
  const postgres = { name: "PostgreSQL", required: true };
  const kubernetes = { name: "Kubernetes", required: false };
  const resume = [
    "Описание проекта\n".padEnd(250),
    "Писал на JS, поддерживал код на JavaScript.\n",
    "Настроил Postgres и обновил PostgreSQL. Развернул сервис в k8s.",
  ]
    .join("")
    .padEnd(600, ".");

  expect(resumeHints(resume, [postgres, kubernetes, javascript], ["JS"])).toEqual({
    ...empty,
    raise: [postgres, javascript],
    once: [kubernetes],
  });
});
