"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { deleteAccountForSession, saveProfileForSession } from "@/account/profile";
import { deleteSession, SESSION_COOKIE } from "@/account/session";
import { accountSettings } from "@/account/settings";
import { sharedDatabase } from "@/db/client";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

const profileInput = z.object({
  skills: z.array(z.string().max(80)).max(300),
  resume: z.string().max(100_000).nullable(),
});

/** Saves the signed-in user's skills and resume. False when not signed in or the input is wrong. */
export async function saveProfileAction(input: unknown): Promise<boolean> {
  const settings = accountSettings();
  const parsed = profileInput.safeParse(input);
  if (settings === null || !parsed.success) return false;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return saveProfileForSession(await sharedDatabase(), token, parsed.data, settings.key);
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
