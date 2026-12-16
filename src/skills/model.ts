import { and, desc, eq, isNull, ne } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobModelSkills, jobs } from "@/db/schema";
import { buildMessages, parseModelReply } from "@/evals/llm";

const URL = "https://api.kilo.ai/api/gateway/chat/completions";
const MODEL = "nvidia/nemotron-3.5-super-vl:free";

export type ModelOptions = {
  fetch: typeof fetch;
  log?: (line: string) => void;
  limit?: number;
  budgetMs?: number;
  timeoutMs?: number;
  pauseMs?: number;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Reply =
  | { kind: "ok"; content: string }
  | { kind: "stop"; reason: string }
  | { kind: "failure"; reason: string };

async function ask(
  fetchFn: typeof fetch,
  job: { title: string; company: string; description: string },
  timeoutMs: number,
): Promise<Reply> {
  let jsonMode = true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetchFn(URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          messages: buildMessages({
            title: job.title,
            company: job.company,
            description: job.description,
            meta: {},
          }),
          temperature: 0,
          max_tokens: 6000,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      return { kind: "failure", reason: error instanceof Error ? error.message : String(error) };
    }

    if (response.status === 429) return { kind: "stop", reason: "HTTP 429" };
    if (response.status === 400 && jsonMode) {
      jsonMode = false;
      continue;
    }
    if (!response.ok) return { kind: "failure", reason: `HTTP ${response.status}` };

    try {
      const text = await response.text();
      const body = JSON.parse(text) as {
        choices?: { message?: { content?: string | null } }[];
      };
      return { kind: "ok", content: body.choices?.[0]?.message?.content ?? "" };
    } catch {
      return { kind: "failure", reason: "unreadable response body" };
    }
  }
  return { kind: "failure", reason: "HTTP 400" };
}

/** Asks the free model for skills of jobs that have no stored model answer yet. */
export async function updateModelSkills(db: Database, options: ModelOptions): Promise<void> {
  const {
    fetch: fetchFn,
    log = () => {},
    limit = 150,
    budgetMs = 15 * 60_000,
    timeoutMs = 90_000,
    pauseMs = 2_000,
  } = options;
  const started = Date.now();

  const rows = await db
    .select({
      id: jobs.id,
      title: jobs.title,
      company: jobs.company,
      description: jobs.description,
    })
    .from(jobs)
    .leftJoin(jobModelSkills, eq(jobModelSkills.jobId, jobs.id))
    .where(and(isNull(jobModelSkills.jobId), ne(jobs.description, "")))
    .orderBy(desc(jobs.publishedAt), desc(jobs.id))
    .limit(limit);

  let asked = 0;
  let stored = 0;
  let failures = 0;
  let lastError = "";
  let stopped: string | null = null;

  for (const [i, job] of rows.entries()) {
    if (i > 0 && pauseMs > 0) await sleep(pauseMs);
    if (Date.now() - started >= budgetMs) {
      stopped = "budget spent";
      break;
    }

    asked += 1;
    const reply = await ask(fetchFn, job, timeoutMs);

    if (reply.kind === "stop") {
      stopped = reply.reason;
      break;
    }
    if (reply.kind === "failure") {
      failures += 1;
      lastError = reply.reason;
      if (failures >= 3) {
        stopped = `3 failures in a row (${lastError})`;
        break;
      }
      continue;
    }

    failures = 0;
    const answer = parseModelReply(reply.content);
    if (answer === null) continue;
    await db.insert(jobModelSkills).values({ jobId: job.id, skills: answer.skills });
    stored += 1;
  }

  log(`model skills: asked ${asked}, stored ${stored}${stopped ? `, stopped: ${stopped}` : ""}`);
}
