import { z } from "zod";
import type { FetchText } from "@/sources/source";
import type { Job } from "./job";

const RATES_URL = "https://api.frankfurter.dev/v2/rates?base=USD";

const PERIOD_MULTIPLIERS: Record<string, number> = {
  annual: 1,
  monthly: 12,
  weekly: 52,
  daily: 260,
  hourly: 2080,
};

const ratesSchema = z.array(
  z.object({
    date: z.string(),
    base: z.string(),
    quote: z.string(),
    rate: z.number().positive(),
  }),
);

function periodMultiplier(period: string): number {
  const multiplier = PERIOD_MULTIPLIERS[period];
  if (multiplier === undefined) throw new Error(`Unknown salary period: ${period}`);
  return multiplier;
}

function convertAmount(amount: number | null, multiplier: number, rate: number): number | null {
  return amount === null ? null : Math.round((amount * multiplier) / rate);
}

/**
 * Builds a salary converter that turns every salary into annual USD. The
 * Frankfurter rates are fetched at most once, lazily, for the whole collection.
 */
export function createSalaryConverter(fetchText: FetchText) {
  let ratesPromise: Promise<Map<string, number>> | null = null;

  function rates(): Promise<Map<string, number>> {
    ratesPromise ??= fetchText(RATES_URL).then((body) => {
      const entries = ratesSchema.parse(JSON.parse(body));
      return new Map(entries.map(({ quote, rate }) => [quote, rate]));
    });
    return ratesPromise;
  }

  return async function convertSalary(salary: Job["salary"]): Promise<Job["salary"]> {
    if (salary === null) return null;

    const multiplier = periodMultiplier(salary.period);

    if (salary.currency === "USD") {
      return {
        min: convertAmount(salary.min, multiplier, 1),
        max: convertAmount(salary.max, multiplier, 1),
        currency: "USD",
        period: "annual",
      };
    }

    // Without a rate the salary is dropped, never the job: a missing currency
    // or a Frankfurter outage must not cost a source its vacancies.
    const rate = await rates().then(
      (table) => table.get(salary.currency),
      () => undefined,
    );
    if (rate === undefined) return null;

    return {
      min: convertAmount(salary.min, multiplier, rate),
      max: convertAmount(salary.max, multiplier, rate),
      currency: "USD",
      period: "annual",
    };
  };
}
