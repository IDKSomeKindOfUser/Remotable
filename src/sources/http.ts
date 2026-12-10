import { setTimeout as wait } from "node:timers/promises";

const ATTEMPTS = 3;
const PAUSE_MS = 1000;
const TIMEOUT_MS = 30_000;

/** Pauses before every request to be gentle with the sources. */
export async function fetchText(url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    await wait(PAUSE_MS * attempt);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`${response.status} from ${url}`);
      return await response.text();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
    }
  }
}
