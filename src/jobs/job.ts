export type WorkFormat = "remote" | "hybrid" | "office" | "unknown";

/** A job without a work format is remote. */
export function workFormatOf(job: Pick<Job, "workFormat">): WorkFormat {
  return job.workFormat ?? "remote";
}

export type JobLanguage = "en" | "ru";

/**
 * Russian when at least 30% of the Latin and Cyrillic letters are Cyrillic,
 * matching the backfill in migration 0012. Text without letters is English.
 */
export function detectJobLanguage(title: string, description: string): JobLanguage {
  const text = `${title} ${description}`;
  const cyrillic = text.match(/[А-Яа-яЁё]/g)?.length ?? 0;
  const letters = text.match(/[A-Za-zА-Яа-яЁё]/g)?.length ?? 0;
  return 10 * cyrillic >= 3 * Math.max(1, letters) ? "ru" : "en";
}

/** An explicit language wins; otherwise it follows the title and description. */
export function jobLanguageOf(job: Pick<Job, "title" | "description" | "language">): JobLanguage {
  return job.language ?? detectJobLanguage(job.title, job.description);
}

export type JobLocation =
  | { kind: "worldwide" }
  /** ISO 3166-1 alpha-2 codes. */
  | { kind: "countries"; countries: string[] }
  /** The source does not say clearly who can apply. */
  | { kind: "unknown" };

/** A vacancy as a source adapter returns it. */
export type Job = {
  source:
    | "himalayas"
    | "wwr"
    | "hn"
    | "remoteok"
    | "company"
    | "arbeitnow"
    | "aidevjobs"
    | "level"
    | "aijobs"
    | "telegram";
  /** Unique within the source. */
  externalId: string;
  url: string;
  title: string;
  company: string;
  /** Plain text. */
  description: string;
  location: JobLocation;
  seniority: string[];
  salary: { min: number | null; max: number | null; currency: string; period: string } | null;
  publishedAt: Date;
  expiresAt: Date;
  logo?: string;
  /** Absent means remote. */
  workFormat?: Exclude<WorkFormat, "remote">;
  city?: string;
  /** Absent means inferred from the title and description. */
  language?: JobLanguage;
};
