import type { Job } from "@/jobs/job";

/** Downloads a page and returns its body. */
export type FetchText = (url: string) => Promise<string>;

export type Source = (fetchText: FetchText) => Promise<Job[]>;
