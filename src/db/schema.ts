import {
  bigint,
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
export const workFormatEnum = pgEnum("work_format", ["remote", "hybrid", "office", "unknown"]);
export const jobLanguageEnum = pgEnum("job_language", ["en", "ru"]);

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
    workFormat: workFormatEnum("work_format").notNull().default("remote"),
    city: text("city"),
    language: jobLanguageEnum("language").notNull().default("en"),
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

/** A person who signed in with GitHub. */
export const users = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  githubId: bigint("github_id", { mode: "number" }).notNull().unique(),
  login: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie token, so a leaked table does not sign anyone in. */
    id: text().primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("sessions_user_id").on(table.userId)],
);

/** The user's skills, resume and letter details. The resume and details are encrypted with RESUME_KEY. */
export const profiles = pgTable("profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  skills: text().array().notNull(),
  resume: text(),
  /** JSON of LetterProfile, encrypted. */
  details: text(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One "Improve with AI" request, kept for a day to limit how often the model is asked. */
export const aiRequests = pgTable(
  "ai_requests",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_requests_created_at").on(table.createdAt)],
);

/**
 * A signed-in user's mark on a vacancy card. No link to jobs: the mark must outlive the vacancy.
 * A taken-off mark stays as "removed" for a while, so another device does not bring it back.
 */
export const jobMarks = pgTable(
  "job_marks",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The first of keys. */
    jobKey: text("job_key").notNull(),
    /** Source and external id of every row of the card. One user's marks never share a key. */
    keys: text().array().notNull(),
    kind: text({ enum: ["applied", "later", "hidden", "removed"] }).notNull(),
    /** The time shown to the user; an undo brings the old one back. */
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull(),
    /** When the last change was made: the newer change wins. */
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    title: text().notNull(),
    company: text().notNull(),
    url: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.jobKey] })],
);
