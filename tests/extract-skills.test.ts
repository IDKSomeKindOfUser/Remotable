import { expect, test } from "vitest";
import { extractSkills } from "@/skills/extract";

const required = (...names: string[]) => names.map((name) => ({ name, required: true }));
const names = (title: string, description: string) =>
  extractSkills(title, description).map((skill) => skill.name);

test("skills are found by any spelling and listed in catalog order", () => {
  expect(extractSkills("Developer", "We use Docker, React.js, Node and Postgres.")).toEqual(
    required("React", "Node.js", "PostgreSQL", "Docker"),
  );
});

test("a skill mentioned several times is listed once", () => {
  expect(names("Node.js Developer", "Node.js, NodeJS and node.js again")).toEqual(["Node.js"]);
});

test("the longest spelling wins when spellings overlap", () => {
  expect(names("", "React Native developer")).toEqual(["React Native"]);
  expect(names("", "ASP.NET Core services")).toEqual(["ASP.NET"]);
  expect(names("", "React Testing Library")).toEqual(["Testing Library"]);
});

test("a skill is not found inside another word", () => {
  expect(names("", "Cypress, JavaScript, Django, Svelte")).toEqual([
    "JavaScript",
    "Svelte",
    "Django",
    "Cypress",
  ]);
  expect(names("", "C++ and C# and Objective-C")).toEqual(["C++", "C#", "Objective-C"]);
  expect(names("", "Golang services")).toEqual(["Go"]);
});

test("short names are found when written as skills", () => {
  expect(names("", "Experience with Go, R and C.")).toEqual(["Go", "C", "R"]);
  expect(names("", "Spring Boot, Express and Rails")).toEqual([
    "Express",
    "Spring",
    "Ruby on Rails",
  ]);
});

test("ordinary words that look like skill names are not skills", () => {
  const text =
    "Ready to go the extra mile and express ideas. Our R&D team talks to C-level clients. " +
    "In spring we meet in person; a node in the graph; rails of the bridge.";
  expect(names("", text)).toEqual([]);
});

test("skills in a nice-to-have section are optional until the next section", () => {
  const description = [
    "Requirements:",
    " * 3+ years with TypeScript.",
    "",
    "Nice to Have:",
    " * Docker",
    " * Kubernetes",
    "",
    "What We Offer:",
    " * Credits for AWS",
  ].join("\n");

  expect(extractSkills("Engineer", description)).toEqual([
    { name: "TypeScript", required: true },
    { name: "AWS", required: true },
    { name: "Docker", required: false },
    { name: "Kubernetes", required: false },
  ]);
});

test("other wordings of an optional section are recognized", () => {
  const headers = [
    "Technical skills (not required):",
    "Bonus points:",
    "Preferred qualifications:",
  ];
  for (const header of headers) {
    expect(extractSkills("", `${header}\n * Redis`), header).toEqual([
      { name: "Redis", required: false },
    ]);
  }
});

test("a single line can mark a skill as optional", () => {
  expect(extractSkills("", " * RDBMS experience (PostgreSQL preferred)")).toEqual([
    { name: "PostgreSQL", required: false },
  ]);
  expect(extractSkills("", "Kubernetes is a plus.")).toEqual([
    { name: "Kubernetes", required: false },
  ]);
  expect(extractSkills("", "Bonus if you know GraphQL.")).toEqual([
    { name: "GraphQL", required: false },
  ]);
});

test("a skill is required if it is required anywhere or named in the title", () => {
  expect(extractSkills("", "Python.\nNice to have:\n * Python 3.12")).toEqual(required("Python"));
  expect(extractSkills("Senior Python Engineer", "Python is a plus.")).toEqual(required("Python"));
});

test("a benefits line about bonuses does not make skills optional", () => {
  expect(extractSkills("", "We use Rust. Quarterly bonuses and Rust conferences.")).toEqual(
    required("Rust"),
  );
});

test("a job without known skills gives an empty list", () => {
  expect(extractSkills("", "")).toEqual([]);
  expect(extractSkills("Office Manager", "Great people, great coffee.")).toEqual([]);
});

test("found in real jobs: common phrases are not skills", () => {
  const text =
    "Work the rest of your hours whenever you want. The GMNST organization at American Express. " +
    "Go to MyBenefits.com for details. Go behind the scenes on our careers page. " +
    "Backed by Spark Capital.";
  expect(names("", text)).toEqual([]);
  expect(names("", "REST APIs, RESTful services, Go and Spark")).toEqual(["Go", "REST", "Spark"]);
});
