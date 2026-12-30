"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { deleteAccountForSession, saveProfileForSession } from "@/account/profile";
import { deleteSession, SESSION_COOKIE, validateSession } from "@/account/session";
import { accountSettings } from "@/account/settings";
import { sharedDatabase } from "@/db/client";
import { sourceEnum } from "@/db/schema";
import { type FeedItem, jobDescription, markedCards, withSendContacts } from "@/jobs/feed";
import { cachedFeedJobs } from "@/jobs/feed-cache";
import { takeAiRequest } from "@/letters/ai-limit";
import { ABOUT_MAX } from "@/letters/details";
import { improveForJob } from "@/letters/improve-job";
import { packSend } from "@/letters/pack";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

const letterDetails = z.object({
  name: z.string().max(100),
  about: z.string().max(ABOUT_MAX),
  github: z.string().max(200),
  portfolio: z.string().max(200),
});

const profileInput = z.object({
  skills: z.array(z.string().max(80)).max(300),
  resume: z.string().max(100_000).nullable(),
  details: letterDetails.optional(),
  version: z.string().nullable().optional(),
});

const jobRefInput = z.object({
  source: z.enum(sourceEnum.enumValues),
  externalId: z.string().min(1).max(200),
});

const markedInput = z.object({
  groups: z.array(z.array(z.string().min(1).max(250)).min(1).max(200)).max(24),
  country: z.string().regex(/^[A-Z]{2}$/),
  skills: z.array(z.string().max(80)).max(300),
});

/** Full cards for the marked jobs, judged for the visitor; null when the input is wrong. */
export async function markedJobsAction(
  groups: unknown,
  country: unknown,
  skills: unknown,
): Promise<(FeedItem | null)[] | null> {
  const parsed = markedInput.safeParse({ groups, country, skills });
  if (!parsed.success) return null;
  const db = await sharedDatabase();
  const jobs = await cachedFeedJobs(db);
  const cards = markedCards(
    jobs,
    { country: parsed.data.country, skills: parsed.data.skills },
    parsed.data.groups,
  );
  const withContacts = packSend(
    await withSendContacts(
      db,
      cards.filter((card): card is FeedItem => card !== null),
    ),
  );
  let next = 0;
  return cards.map((card) => (card === null ? null : (withContacts[next++] ?? card)));
}

/** Saves the signed-in user's skills and resume. False when not signed in or the input is wrong. */
export async function saveProfileAction(input: unknown): Promise<boolean | "conflict"> {
  const settings = accountSettings();
  const parsed = profileInput.safeParse(input);
  if (settings === null || !parsed.success) return false;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return saveProfileForSession(
    await sharedDatabase(),
    token,
    parsed.data,
    settings.key,
    parsed.data.version ?? null,
  );
}

/** The posting text of one stored job for the cover letter, or null when the request is wrong. */
export async function jobDescriptionAction(
  source: unknown,
  externalId: unknown,
): Promise<string | null> {
  const parsed = jobRefInput.safeParse({ source, externalId });
  if (!parsed.success) return null;
  return jobDescription(await sharedDatabase(), parsed.data.source, parsed.data.externalId);
}

/**
 * Asks the model for one extra paragraph of the cover letter. Only for a signed-in user
 * within the AI limits. Null without a session, over the limit, on bad input or failure.
 */
export async function improveLetterAction(input: unknown): Promise<string | null> {
  const db = await sharedDatabase();
  const session = await validateSession(db, (await cookies()).get(SESSION_COOKIE)?.value);
  if (session === null || !(await takeAiRequest(db, session.userId))) return null;
  return improveForJob(db, input, { fetch });
}

/** Ends the session and forgets the skills in this browser, so the next visitor starts clean. */
export async function signOutAction(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(await sharedDatabase(), token);
  store.delete(SESSION_COOKIE);
  store.delete(USER_SKILLS_COOKIE);
}

/** Deletes the account, its sessions and profile, and the skills cookie of this browser. */
export async function deleteAccountAction(): Promise<void> {
  const store = await cookies();
  await deleteAccountForSession(await sharedDatabase(), store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  store.delete(USER_SKILLS_COOKIE);
}
