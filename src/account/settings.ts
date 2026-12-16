import { parseResumeKey } from "./crypto";
import { type GithubConfig, githubConfig } from "./github";

/** Sign-in settings from the environment, or null when GitHub keys or RESUME_KEY are missing. */
export function accountSettings(
  env: Record<string, string | undefined> = process.env,
): { github: GithubConfig; key: Buffer } | null {
  const github = githubConfig(env);
  if (github === null) return null;
  try {
    return { github, key: parseResumeKey(env.RESUME_KEY) };
  } catch {
    return null;
  }
}
