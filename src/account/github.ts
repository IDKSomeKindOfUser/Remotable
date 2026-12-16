import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

export type GithubConfig = { clientId: string; clientSecret: string };

/** Sign-in is on only when both keys of the GitHub OAuth app are set. */
export function githubConfig(env: Record<string, string | undefined>): GithubConfig | null {
  const clientId = env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = env.GITHUB_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Random state against forged callbacks and a PKCE verifier against a stolen code. */
export function newOAuthState(): { state: string; verifier: string } {
  return {
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
  };
}

/** No scopes: the public profile is enough to tell users apart. */
export function githubAuthorizeUrl(
  config: GithubConfig,
  { state, verifier, redirectUri }: { state: string; verifier: string; redirectUri: string },
): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    allow_signup: "true",
  }).toString();
  return url.toString();
}

const tokenSchema = z.object({ access_token: z.string().min(1) });
const userSchema = z.object({ id: z.number().int().positive(), login: z.string().min(1) });

/** Trades the callback code for the GitHub user. Throws on any failure. */
export async function fetchGithubUser(
  config: GithubConfig,
  { code, verifier, redirectUri }: { code: string; verifier: string; redirectUri: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ id: number; login: string }> {
  const tokenResponse = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenResponse.ok) throw new Error(`GitHub token request failed: ${tokenResponse.status}`);
  const token = tokenSchema.parse(await tokenResponse.json()).access_token;

  const userResponse = await fetchImpl("https://api.github.com/user", {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "user-agent": "remotable",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userResponse.ok) throw new Error(`GitHub user request failed: ${userResponse.status}`);
  const { id, login } = userSchema.parse(await userResponse.json());
  return { id, login };
}
