import { NextResponse } from "next/server";
import { githubAuthorizeUrl, newOAuthState } from "@/account/github";
import { accountSettings } from "@/account/settings";
import { encodeOAuthCookie, OAUTH_COOKIE, OAUTH_COOKIE_SECONDS } from "@/account/sign-in";

export const dynamic = "force-dynamic";

/** Starts GitHub sign-in: remembers the state in a short cookie and goes to GitHub. */
export function GET(request: Request) {
  const settings = accountSettings();
  if (settings === null) return NextResponse.redirect(new URL("/", request.url));
  const oauth = newOAuthState();
  const redirectUri = new URL("/auth/github/callback", request.url).toString();
  const response = NextResponse.redirect(
    githubAuthorizeUrl(settings.github, { ...oauth, redirectUri }),
  );
  response.cookies.set(OAUTH_COOKIE, encodeOAuthCookie(oauth), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/auth/github",
    maxAge: OAUTH_COOKIE_SECONDS,
  });
  return response;
}
