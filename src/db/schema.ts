import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type { FoundSkill } from "@/skills/extract";

export const sourceEnum = pgEnum("source", [
  "himalayas",
  "wwr",
  "hn",
  "remoteok",
  "company",
  "arbeitnow",
  "aidevjobs",
  "level",
  "aijobs",
  "telegram",
]);
export const locationKindEnum = pgEnum("location_kind", ["worldwide", "countries", "unknown"]);

export const jobs = pgTable(
  "jobs",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    source: sourceEnum().notNull(),
    externalId: text("external_id").notNull(),
    url: text().notNull(),
    title: text().notNull(),
    company: text().notNull(),
    description: text().notNull(),
    locationKind: locationKindEnum("location_kind").notNull(),
    /** Filled only when the location kind is "countries". */
    countries: text().array().notNull(),
    seniority: text().array().notNull(),
    salaryMin: doublePrecision("salary_min"),
    salaryMax: doublePrecision("salary_max"),
    salaryCurrency: text("salary_currency"),
    salaryPeriod: text("salary_period"),
    logoUrl: text("logo_url"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("jobs_source_external_id").on(table.source, table.externalId),
    index("jobs_published_at").on(table.publishedAt),
  ],
);

export const logoColors = pgTable("logo_colors", {
  url: text().primaryKey(),
  color: text(),
});

/** When the last collect finished, on the single row with id 1. */
export const collectStamp = pgTable("collect_stamp", {
  id: integer().primaryKey(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull(),
});

export const skills = pgTable("skills", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

export const jobSkills = pgTable(
  "job_skills",
  {
    jobId: integer("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    skillId: integer("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    /** False for a nice-to-have skill. */
    required: boolean().notNull(),
  },
  (table) => [primaryKey({ columns: [table.jobId, table.skillId] })],
);

/** Skills found by the model, kept apart from the rules so saveJobs never overwrites them. */
export const jobModelSkills = pgTable("job_model_skills", {
  jobId: integer("job_id")
    .primaryKey()
    .references(() => jobs.id, { onDelete: "cascade" }),
  skills: jsonb().$type<FoundSkill[]>().notNull(),
});
