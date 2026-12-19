export type WorkFormat = "remote" | "hybrid" | "office" | "unknown";

/** A job without a work format is remote. */
export function workFormatOf(job: Pick<Job, "workFormat">): WorkFormat {
  return job.workFormat ?? "remote";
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
};
