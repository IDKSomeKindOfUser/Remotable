import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { pdfText } from "@/skills/pdf-text";
import { skillsFromResume } from "@/skills/resume";

const fixture = async (name: string) =>
  new Uint8Array(await readFile(new URL(`./fixtures/${name}`, import.meta.url)));

test("finds known skills by any spelling, once each, in catalog order", () => {
  const text = [
    "Built dashboards with React.js and Next.js on a Node backend.",
    "Data in Postgres, deployed with docker and k8s. More React later.",
    "Skills: TypeScript, Python, cooking, public speaking",
  ].join("\n");

  expect(skillsFromResume(text)).toEqual([
    "TypeScript",
    "Python",
    "React",
    "Next.js",
    "Node.js",
    "PostgreSQL",
    "Docker",
    "Kubernetes",
  ]);
});

test("text without known skills gives none", () => {
  expect(skillsFromResume("")).toEqual([]);
  expect(skillsFromResume("Cooking, gardening and public speaking.")).toEqual([]);
});

test("reads the text of a PDF resume and finds its skills", async () => {
  const text = await pdfText(await fixture("resume.pdf"));

  expect(text).toContain("Fullstack engineer");
  expect(skillsFromResume(text)).toEqual([
    "TypeScript",
    "Python",
    "React",
    "Next.js",
    "Tailwind CSS",
    "Node.js",
    "Express",
    "FastAPI",
    "PostgreSQL",
    "Docker",
    "Kubernetes",
    "Git",
  ]);
});

test("a PDF without a text layer, like a scan, gives empty text", async () => {
  expect(await pdfText(await fixture("resume-scan.pdf"))).toBe("");
});

test("bytes that are not a PDF are rejected", async () => {
  await expect(pdfText(new TextEncoder().encode("not a pdf"))).rejects.toThrow();
});
