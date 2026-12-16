import { expect, test } from "vitest";
import { templateLetter } from "@/letters/template";

const base = {
  title: "Senior Frontend Engineer",
  company: "Acme",
  matched: ["TypeScript", "React", "Next.js"],
  missingRequired: [],
};

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

test("names the role, the company and the matched skills", () => {
  const letter = templateLetter(base);
  expect(letter).toContain("Senior Frontend Engineer");
  expect(letter).toContain("Acme");
  expect(letter).toContain("TypeScript, React and Next.js");
});

test("leaves a placeholder for the name instead of inventing one", () => {
  expect(templateLetter(base)).toContain("[Your name]");
});

test("says nothing about gaps when no required skill is missing", () => {
  expect(templateLetter(base)).not.toMatch(/haven't|not yet|quickly/i);
});

test("does not name missing skills, stresses learning fast instead", () => {
  const letter = templateLetter({ ...base, missingRequired: ["GraphQL", "Go"] });
  expect(letter).not.toContain("GraphQL");
  expect(letter).not.toMatch(/\bGo\b/);
  expect(letter).not.toMatch(/haven't|not yet/i);
  expect(letter).toMatch(/quickly/i);
});

test("lists at most five matched skills", () => {
  const letter = templateLetter({
    ...base,
    matched: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL", "Docker", "AWS"],
  });
  expect(letter).toContain("Node.js and PostgreSQL");
  expect(letter).not.toContain("Docker");
  expect(letter).not.toContain("AWS");
});

test("still reads well with no matched skills", () => {
  const letter = templateLetter({ ...base, matched: [] });
  expect(letter).toContain("Senior Frontend Engineer");
  expect(letter).not.toMatch(/work with\s*[,.]/);
  expect(letter).not.toContain("undefined");
});

test("greets without a company name when it is empty", () => {
  const letter = templateLetter({ ...base, company: "  " });
  expect(letter.startsWith("Hello,")).toBe(true);
});

test("stays short", () => {
  const letter = templateLetter({
    ...base,
    matched: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL"],
    missingRequired: ["GraphQL", "Kubernetes"],
  });
  expect(words(letter)).toBeLessThanOrEqual(150);
});

const profile = {
  name: "Aidar Test",
  about: "I have built web apps for three years.",
  github: "https://github.com/aidar-test",
  portfolio: "https://aidar.dev",
};

test("signs with the profile name and links", () => {
  const letter = templateLetter({ ...base, profile });
  expect(letter).not.toContain("[Your name]");
  expect(letter).toContain(
    "Best regards,\nAidar Test\nhttps://github.com/aidar-test\nhttps://aidar.dev",
  );
});

test("puts the about text into the letter", () => {
  expect(templateLetter({ ...base, profile })).toContain("I have built web apps for three years.");
});

test("skips empty profile fields", () => {
  const letter = templateLetter({
    ...base,
    profile: { name: " ", about: "", github: "", portfolio: "" },
  });
  expect(letter).toContain("Best regards,\n[Your name]");
  expect(letter.endsWith("[Your name]")).toBe(true);
});

test("says where the applicant works from, with UTC offset for a one-zone country", () => {
  expect(templateLetter({ ...base, country: "Kyrgyzstan" })).toContain(
    "I work remotely from Kyrgyzstan (UTC+6).",
  );
});

test("names a country without a fixed offset plainly", () => {
  const letter = templateLetter({ ...base, country: "Germany" });
  expect(letter).toContain("I work remotely from Germany.");
  expect(letter).not.toContain("UTC");
});

test("adds the RemoteOK anti-spam word as a P.S.", () => {
  const description =
    "Great job. Please mention the word **COMFORTABLY** and tag RNDUuOTMuMTY4Ljgy when applying to show you read the job post completely (#RNDUuOTMuMTY4Ljgy).";
  const letter = templateLetter({ ...base, description });
  expect(letter.endsWith("P.S. COMFORTABLY #RNDUuOTMuMTY4Ljgy")).toBe(true);
});

test("adds no P.S. when the posting asks for nothing", () => {
  expect(templateLetter({ ...base, description: "Plain posting." })).not.toContain("P.S.");
});

test("stays short with a full profile", () => {
  const letter = templateLetter({
    ...base,
    matched: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL"],
    missingRequired: ["GraphQL"],
    country: "Kyrgyzstan",
    profile: {
      ...profile,
      about:
        "I have built web apps for three years, mostly dashboards and internal tools for small teams.",
    },
  });
  expect(words(letter)).toBeLessThanOrEqual(150);
});
