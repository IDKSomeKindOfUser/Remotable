import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/account/session";
import { accountSettings } from "@/account/settings";
import { finishGithubSignIn, OAUTH_COOKIE } from "@/account/sign-in";
import { sharedDatabase } from "@/db/client";
import { parseUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";

export const dynamic = "force-dynamic";

/** GitHub sends the visitor back here. On success a session cookie is set. */
export async function GET(request: NextRequest) {
  const settings = accountSettings();
  if (settings === null) return NextResponse.redirect(new URL("/", request.url));

  const result = await finishGithubSignIn(await sharedDatabase(), {
    code: request.nextUrl.searchParams.get("code"),
    state: request.nextUrl.searchParams.get("state"),
    oauthCookie: request.cookies.get(OAUTH_COOKIE)?.value,
    cookieSkills: parseUserSkills(request.cookies.get(USER_SKILLS_COOKIE)?.value),
    config: settings.github,
    redirectUri: new URL("/auth/github/callback", request.url).toString(),
  });

  const response = NextResponse.redirect(new URL(result.ok ? "/" : "/?signin=failed", request.url));
  response.cookies.delete({ name: OAUTH_COOKIE, path: "/auth/github" });
  if (result.ok) {
    response.cookies.set(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });
  }
  return response;
}
