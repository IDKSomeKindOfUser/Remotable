// Runs free models on the eval set and compares them with the rules.
// Usage: npm run eval:llm -- --provider ovh --model gpt-oss-120b [--runs 3] [--holdout] [--limit 5]
// Replies are cached in .data/evals-llm, so a stopped run resumes where it left off.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadEvalRecords } from "@/evals/dataset";
import { buildMessages, parseModelReply } from "@/evals/llm";
import type { EvalSummary, ProgramAnswer } from "@/evals/metrics";
import { type AnswerFor, runEval, runEvalWith } from "@/evals/run";

const PROVIDERS = {
  kilo: { url: "https://api.kilo.ai/api/gateway/chat/completions", gapMs: 2000 },
  ovh: { url: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", gapMs: 61000 },
} as const;

type Cached = { reply: string; ms: number; error?: string };

const args = process.argv.slice(2);
const option = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};
const providerName = option("provider") as keyof typeof PROVIDERS | undefined;
const model = option("model");
if (providerName === undefined || !(providerName in PROVIDERS) || model === undefined) {
  console.error("Usage: --provider kilo|ovh --model <id> [--runs N] [--holdout] [--limit N]");
  process.exit(1);
}
const provider = PROVIDERS[providerName];
const runs = Number(option("runs") ?? 1);
const part = args.includes("--holdout") ? "holdout" : "work";
const limit = Number(option("limit") ?? Number.POSITIVE_INFINITY);

const records = loadEvalRecords();
const chosen = records.filter((record) => record.part === part).slice(0, limit);
const dir = ".data/evals-llm";
mkdirSync(dir, { recursive: true });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(content: ReturnType<typeof buildMessages>): Promise<Cached> {
  let jsonMode = true;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const started = Date.now();
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: content,
          temperature: 0,
          max_tokens: 6000,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(180_000),
      });
      const text = await response.text();
      if (response.status === 429 || response.status >= 500) {
        console.log(`  ${response.status}, waiting 65 s`);
        await sleep(65_000);
        continue;
      }
      if (response.status === 400 && jsonMode) {
        jsonMode = false;
        continue;
      }
      if (!response.ok) {
        return {
          reply: "",
          ms: Date.now() - started,
          error: `${response.status} ${text.slice(0, 200)}`,
        };
      }
      const body = JSON.parse(text) as { choices?: { message?: { content?: string | null } }[] };
      return { reply: body.choices?.[0]?.message?.content ?? "", ms: Date.now() - started };
    } catch (error) {
      console.log(`  ${String(error).slice(0, 120)}, retrying`);
      await sleep(10_000);
    }
  }
  return { reply: "", ms: 0, error: "gave up after retries" };
}

const ratioKeys: (keyof EvalSummary)[] = [
  "skillsPrecision",
  "skillsRecall",
  "skillsFlag",
  "salaryExact",
  "levelExact",
  "locationExact",
  "kgExact",
  "verdictSame",
];
const countKeys: (keyof EvalSummary)[] = ["salaryInvented", "kgFalseYes", "verdictFalseMatch"];

type VariantName = "model" | "hybrid";

const variants: {
  name: VariantName;
  build: (model: ProgramAnswer | null, rules: ProgramAnswer) => ProgramAnswer | null;
}[] = [
  { name: "model", build: (answer) => answer },
  // Hybrid: skills from the model, everything else from the rules; a broken reply falls back to the rules.
  {
    name: "hybrid",
    build: (answer, rules) => (answer === null ? rules : { ...rules, skills: answer.skills }),
  },
];

const safeModel = model.replace(/[^\w.-]+/g, "_");
const perRun: Record<VariantName, { summary: EvalSummary; broken: number }[]> = {
  model: [],
  hybrid: [],
};
const times: number[] = [];

for (let run = 1; run <= runs; run += 1) {
  const file = join(dir, `${providerName}__${safeModel}__${part}__run${run}.json`);
  const cache: Record<string, Cached> = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : {};
  for (const [index, record] of chosen.entries()) {
    const cached = cache[record.id];
    if (cached !== undefined && cached.error === undefined) continue;
    const result = await ask(buildMessages(record.input));
    cache[record.id] = result;
    writeFileSync(file, JSON.stringify(cache, null, 2));
    const ok = parseModelReply(result.reply) !== null;
    console.log(
      `run ${run} ${index + 1}/${chosen.length} ${record.id} ${result.ms} ms ${ok ? "ok" : `BROKEN ${result.error ?? ""}`}`,
    );
    await sleep(provider.gapMs);
  }
  for (const record of chosen) {
    const cached = cache[record.id];
    if (cached === undefined) continue;
    times.push(cached.ms);
  }

  const ids = new Set(chosen.map((record) => record.id));
  const subset = records.filter((record) => ids.has(record.id));
  for (const variant of variants) {
    const answerFor: AnswerFor = (record, rules) => {
      const cached = cache[record.id];
      if (cached === undefined) return null;
      return variant.build(parseModelReply(cached.reply), rules);
    };
    const result = runEvalWith(subset, part, answerFor);
    perRun[variant.name].push({ summary: result.summary, broken: result.broken });
  }
}

const ids = new Set(chosen.map((record) => record.id));
const rules = runEval(
  records.filter((record) => ids.has(record.id)),
  part,
);

const pct = (value: number) => `${(value * 100).toFixed(1)}`;
const spread = (values: number[], format: (value: number) => string) => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const range = Math.max(...values) - Math.min(...values);
  return values.length > 1 ? `${format(mean)} ±${format(range / 2)}` : format(mean);
};

console.log(`\n${providerName} ${model}, part ${part}, ${chosen.length} jobs, ${runs} run(s)`);
console.table([
  ...ratioKeys.map((key) => ({
    metric: `${key} %`,
    rules: pct(rules.summary[key] as number),
    model: spread(
      perRun.model.map((entry) => entry.summary[key] as number),
      pct,
    ),
    hybrid: spread(
      perRun.hybrid.map((entry) => entry.summary[key] as number),
      pct,
    ),
  })),
  ...countKeys.map((key) => ({
    metric: key,
    rules: String(rules.summary[key]),
    model: spread(
      perRun.model.map((entry) => entry.summary[key] as number),
      String,
    ),
    hybrid: spread(
      perRun.hybrid.map((entry) => entry.summary[key] as number),
      String,
    ),
  })),
  {
    metric: "broken %",
    rules: "0.0",
    model: spread(
      perRun.model.map((entry) => entry.broken / chosen.length),
      pct,
    ),
    hybrid: "falls back to rules",
  },
]);
const sorted = [...times].sort((a, b) => a - b);
console.log(
  `Time per job: median ${sorted[Math.floor(sorted.length / 2)]} ms, max ${sorted.at(-1)} ms`,
);

writeFileSync(
  join(dir, `summary__${providerName}__${safeModel}__${part}.json`),
  JSON.stringify(
    {
      provider: providerName,
      model,
      part,
      jobs: chosen.length,
      runs,
      rules: rules.summary,
      perRun,
    },
    null,
    2,
  ),
);
