import { timingSafeEqual } from "node:crypto";
import type { Database } from "@/db/client";
import { fetchGithubUser, type GithubConfig } from "./github";
import { seedSkills, upsertGithubUser } from "./profile";
import { createSession } from "./session";

/** Short-lived cookie with the OAuth state and PKCE verifier, set before going to GitHub. */
export const OAUTH_COOKIE = "remotable_oauth";
export const OAUTH_COOKIE_SECONDS = 10 * 60;

export function encodeOAuthCookie({ state, verifier }: { state: string; verifier: string }) {
  return `${state}.${verifier}`;
}

function decodeOAuthCookie(value: string | undefined): { state: string; verifier: string } | null {
  const [state, verifier, extra] = (value ?? "").split(".");
  if (!state || !verifier || extra !== undefined) return null;
  return { state, verifier };
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export type SignInResult =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; reason: "state" | "github" };

/**
 * The GitHub callback: checks the state, asks GitHub who the user is, creates the
 * user and a session. Skills picked before signing in go to a profile without skills.
 */
export async function finishGithubSignIn(
  db: Database,
  input: {
    code: string | null;
    state: string | null;
    oauthCookie: string | undefined;
    cookieSkills: string[];
    config: GithubConfig;
    redirectUri: string;
    fetchImpl?: typeof fetch;
  },
): Promise<SignInResult> {
  const stored = decodeOAuthCookie(input.oauthCookie);
  if (stored === null || !input.code || !input.state || !sameText(input.state, stored.state)) {
    return { ok: false, reason: "state" };
  }

  let githubUser: { id: number; login: string };
  try {
    githubUser = await fetchGithubUser(
      input.config,
      { code: input.code, verifier: stored.verifier, redirectUri: input.redirectUri },
      input.fetchImpl,
    );
  } catch {
    return { ok: false, reason: "github" };
  }

  const userId = await upsertGithubUser(db, githubUser);
  await seedSkills(db, userId, input.cookieSkills);
  const session = await createSession(db, userId);
  return { ok: true, ...session };
}
