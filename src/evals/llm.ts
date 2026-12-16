import { countries } from "countries-list";
import { z } from "zod";
import { countriesIn } from "@/jobs/places";
import { SKILLS } from "@/skills/catalog";
import type { FoundSkill } from "@/skills/extract";
import { normalizeSkill } from "@/skills/normalize";
import type { ProgramAnswer } from "./metrics";

export type ChatMessage = { role: "system" | "user"; content: string };

export type JobInput = {
  title: string;
  company: string;
  description: string;
  meta: Record<string, unknown>;
};

const LEVELS = ["Junior", "Mid", "Senior", "Staff", "Principal", "Lead"];
const MAX_DESCRIPTION = 12000;

const SYSTEM = `You read one remote job posting and return only a JSON object, no other text:
{"skills":[{"name":string,"required":boolean}],
 "salary":{"min":number|null,"max":number|null,"currency":string,"period":"annual"|"monthly"|"hourly"}|null,
 "level":string[],
 "location":{"kind":"worldwide"|"countries"|"unknown","countries":string[],"regions":string[]}}

Skills
- Use only names from this catalog, spelled as here: ${SKILLS.map((skill) => skill.name).join(", ")}.
- Only what this role needs. Other open roles on the page, the company's general stack and its customers' products are not skills.
- required: true for what the posting asks for; false for "nice to have", "desired", "bonus".

Salary
- null when the posting gives no pay. Several ranges become one: the lowest minimum and the highest maximum. An on-target-earnings range counts. Currency is an ISO code like USD.

Level
- From the title; use the text only when the title says nothing. Allowed: ${LEVELS.join(", ")}. "Senior Staff" is Staff, "Mid-level" or "Middle" is Mid, a working student or intern is Junior. Empty list when not stated.

Location: where the candidate may live and work from
- worldwide: anyone anywhere. countries: ISO 3166-1 alpha-2 codes and/or region names (EU, Europe, EMEA, APAC, Asia, LATAM, Americas, North America, Africa, Oceania). unknown: the posting does not say.
- A restriction in the text beats the source's region field. An explicit country list beats a region name. Company headquarters is not a residence rule. An office or hybrid job counts as that city's country.`;

/** Chat messages asking a model to parse one posting. */
export function buildMessages(input: JobInput): ChatMessage[] {
  const user = [
    `Title: ${input.title}`,
    `Company: ${input.company}`,
    `Source fields: ${JSON.stringify(input.meta)}`,
    "Description:",
    input.description.slice(0, MAX_DESCRIPTION),
  ].join("\n");
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: user },
  ];
}

const PERIODS: Record<string, string> = {
  annual: "annual",
  year: "annual",
  yearly: "annual",
  annually: "annual",
  monthly: "monthly",
  month: "monthly",
  hourly: "hourly",
  hour: "hourly",
};

const replySchema = z.object({
  skills: z.array(z.object({ name: z.string(), required: z.boolean() })),
  salary: z
    .object({
      min: z.number().nullable(),
      max: z.number().nullable(),
      currency: z.string(),
      period: z.string(),
    })
    .nullable(),
  level: z.array(z.string()),
  location: z.object({
    kind: z.enum(["worldwide", "countries", "unknown"]),
    countries: z.array(z.string()).default([]),
    regions: z.array(z.string()).default([]),
  }),
});

function jsonIn(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

function countriesLocation(codes: string[], regions: string[]): ProgramAnswer["location"] {
  const found = new Set<string>();
  for (const raw of codes) {
    const code = raw.toUpperCase();
    if (code in countries) found.add(code);
  }
  for (const region of regions) {
    for (const code of countriesIn(region)) found.add(code);
  }
  return found.size === 0
    ? { kind: "unknown" }
    : { kind: "countries", countries: [...found].sort() };
}

/** Validated program answer from a model's reply, or null when the reply is broken. */
export function parseModelReply(text: string): ProgramAnswer | null {
  const parsed = replySchema.safeParse(jsonIn(text));
  if (!parsed.success) return null;
  const reply = parsed.data;

  const skills: FoundSkill[] = [];
  for (const skill of reply.skills) {
    const name = normalizeSkill(skill.name);
    if (name !== null && !skills.some((found) => found.name === name)) {
      skills.push({ name, required: skill.required });
    }
  }

  const { salary } = reply;
  const pay =
    salary === null || (salary.min === null && salary.max === null)
      ? null
      : {
          min: salary.min,
          max: salary.max,
          currency: salary.currency.toUpperCase(),
          period: PERIODS[salary.period.toLowerCase()] ?? salary.period,
        };

  const level = reply.level.filter((name) => LEVELS.includes(name));

  const location: ProgramAnswer["location"] =
    reply.location.kind === "countries"
      ? countriesLocation(reply.location.countries, reply.location.regions)
      : { kind: reply.location.kind };

  return { skills, salary: pay, level, location };
}
