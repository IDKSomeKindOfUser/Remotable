import { createHash, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchGithubUser, githubAuthorizeUrl, githubConfig, newOAuthState } from "@/account/github";
import { profileForSession, saveProfileForSession } from "@/account/profile";
import { encodeOAuthCookie, finishGithubSignIn } from "@/account/sign-in";
import { openDatabase } from "@/db/client";
import { sessions, users } from "@/db/schema";

const config = { clientId: "client-1", clientSecret: "secret-1" };
const redirectUri = "https://remotable.test/auth/github/callback";
const key = randomBytes(32);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** GitHub with one user: the token endpoint checks the code and the verifier. */
function fakeGithub(
  user: { id: number; login: string },
  expected: { code: string; verifier: string },
) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === "https://github.com/login/oauth/access_token") {
      const body = new URLSearchParams(String(init?.body));
      if (body.get("code") !== expected.code || body.get("code_verifier") !== expected.verifier) {
        return json({ error: "bad_verification_code" });
      }
      return json({ access_token: "gho_token", token_type: "bearer", scope: "" });
    }
    if (url === "https://api.github.com/user") {
      const auth = new Headers(init?.headers).get("authorization");
      return auth === "Bearer gho_token" ? json(user) : json({ message: "Bad credentials" }, 401);
    }
    return new Response("not found", { status: 404 });
  });
}

describe("GitHub OAuth", () => {
  it("is off without both keys", () => {
    expect(githubConfig({})).toBeNull();
    expect(githubConfig({ GITHUB_CLIENT_ID: "a" })).toBeNull();
    expect(githubConfig({ GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b" })).toEqual({
      clientId: "a",
      clientSecret: "b",
    });
  });

  it("sends the visitor to GitHub with state and a PKCE challenge, asking no scopes", () => {
    const { state, verifier } = newOAuthState();
    expect(state).not.toBe(newOAuthState().state);
    expect(verifier.length).toBeGreaterThanOrEqual(43);

    const url = new URL(githubAuthorizeUrl(config, { state, verifier, redirectUri }));
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("redirect_uri")).toBe(redirectUri);
    expect(url.searchParams.get("state")).toBe(state);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(verifier).digest("base64url"),
    );
    expect(url.searchParams.get("scope") ?? "").toBe("");
    expect(url.searchParams.get("allow_signup")).toBe("true");
  });

  it("trades the code for the GitHub user", async () => {
    const fetchImpl = fakeGithub({ id: 7, login: "octo" }, { code: "c1", verifier: "v1" });
    const user = await fetchGithubUser(
      config,
      { code: "c1", verifier: "v1", redirectUri },
      fetchImpl,
    );
    expect(user).toEqual({ id: 7, login: "octo" });

    const [, init] = fetchImpl.mock.calls[0] ?? [];
    const body = new URLSearchParams(String(init?.body));
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("accept")).toBe("application/json");
    expect(body.get("client_id")).toBe("client-1");
    expect(body.get("client_secret")).toBe("secret-1");
    expect(body.get("redirect_uri")).toBe(redirectUri);
  });

  it("fails on a bad code, a failed user request or a strange user", async () => {
    const good = fakeGithub({ id: 7, login: "octo" }, { code: "c1", verifier: "v1" });
    await expect(
      fetchGithubUser(config, { code: "wrong", verifier: "v1", redirectUri }, good),
    ).rejects.toThrow();

    const down = vi.fn(async () => new Response("down", { status: 502 }));
    await expect(
      fetchGithubUser(config, { code: "c1", verifier: "v1", redirectUri }, down),
    ).rejects.toThrow();

    const strange = fakeGithub({ id: -1, login: "" }, { code: "c1", verifier: "v1" });
    await expect(
      fetchGithubUser(config, { code: "c1", verifier: "v1", redirectUri }, strange),
    ).rejects.toThrow();
  });
});

describe("finishGithubSignIn", () => {
  let db: Awaited<ReturnType<typeof openDatabase>>;
  const oauth = { state: "state-123", verifier: "verifier-456" };
  const fetchImpl = fakeGithub({ id: 7, login: "octo" }, { code: "c1", verifier: oauth.verifier });

  beforeEach(async () => {
    db = await openDatabase();
    fetchImpl.mockClear();
  });

  const base = () => ({
    code: "c1",
    state: oauth.state,
    oauthCookie: encodeOAuthCookie(oauth),
    cookieSkills: [] as string[],
    config,
    redirectUri,
    fetchImpl,
  });

  it("refuses a missing or different state before asking GitHub", async () => {
    for (const change of [
      { state: "other" },
      { state: null },
      { oauthCookie: undefined },
      { oauthCookie: "garbage" },
      { code: null },
    ]) {
      expect(await finishGithubSignIn(db, { ...base(), ...change })).toEqual({
        ok: false,
        reason: "state",
      });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it("reports a GitHub failure without creating anything", async () => {
    const result = await finishGithubSignIn(db, { ...base(), code: "wrong" });
    expect(result).toEqual({ ok: false, reason: "github" });
    expect(await db.select().from(users)).toHaveLength(0);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("creates the user and a session, taking skills from the cookie once", async () => {
    const result = await finishGithubSignIn(db, {
      ...base(),
      cookieSkills: ["React", "Go"],
    });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    expect(await profileForSession(db, result.token, key)).toEqual({
      login: "octo",
      profile: { skills: ["React", "Go"], resume: null },
    });

    await saveProfileForSession(db, result.token, { skills: ["Rust"], resume: "CV" }, key);
    const again = await finishGithubSignIn(db, { ...base(), cookieSkills: ["PHP"] });
    if (!again.ok) throw new Error(`sign-in failed: ${again.reason}`);
    expect(await profileForSession(db, again.token, key)).toEqual({
      login: "octo",
      profile: { skills: ["Rust"], resume: "CV" },
    });
    expect(await db.select().from(users)).toHaveLength(1);
  });
});
