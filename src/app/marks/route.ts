import { cookies } from "next/headers";
import { syncMarksForSession } from "@/account/marks";
import { SESSION_COOKIE } from "@/account/session";
import { accountSettings } from "@/account/settings";
import { sharedDatabase } from "@/db/client";
import { isMarkOp, type MarkOp, OPS_MAX } from "@/marks/merge";

function answer(status: number, body: object = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Only our own page may send JSON here; a form on another site cannot. */
function isOwnRequest(headers: Headers): boolean {
  const type = headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return false;
  const origin = headers.get("origin");
  if (origin === null) return true;
  return URL.canParse(origin) && new URL(origin).host === headers.get("host");
}

/** The whole body is refused when any part of it is wrong. */
function readBody(body: unknown): { owner: string; ops: MarkOp[] } | null {
  if (body === null || typeof body !== "object") return null;
  const { owner, ops } = body as Record<string, unknown>;
  if (typeof owner !== "string" || !Array.isArray(ops)) return null;
  if (ops.length > OPS_MAX || !ops.every(isMarkOp)) return null;
  return { owner, ops };
}

/** Takes the mark changes of a signed-in browser and returns all marks of the account. */
export async function POST(request: Request): Promise<Response> {
  if (!isOwnRequest(request.headers)) return answer(403);
  if (accountSettings() === null) return answer(401);
  const body = readBody(await request.json().catch(() => null));
  if (body === null) return answer(400);
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    const marks = await syncMarksForSession(await sharedDatabase(), token, body.owner, body.ops);
    return marks === null ? answer(401) : answer(200, { marks });
  } catch (error) {
    // The query error lists its parameters, that is the user's marks; the cause does not.
    const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    console.error("Could not sync marks:", reason instanceof Error ? reason.message : "unknown");
    return answer(503);
  }
}
