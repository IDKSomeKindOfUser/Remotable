"use client";

import { type FormEvent, useTransition } from "react";
import { type Lang, messages } from "@/i18n/messages";
import { forgetMarks, hasQueuedMarks, type SyncResult, syncMarks } from "@/marks/account";
import { AccountSignIn } from "./account-sign-in";

const SYNC_WAIT_MS = 3000;

/**
 * Takes the marks out of this browser once the account has them all. Otherwise they stay
 * and go to the account when the same user signs in again.
 */
async function leaveMarks(owner: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SyncResult>((resolve) => {
    timer = setTimeout(() => resolve("failed"), SYNC_WAIT_MS);
  });
  const result = await Promise.race([syncMarks(owner, fetch, false), late]);
  clearTimeout(timer);
  if (result === "synced" && !hasQueuedMarks()) forgetMarks();
}

/** Header part: a GitHub sign-in link, or the login with a sign-out button. Empty until set up. */
export function AccountControls({
  lang,
  enabled,
  login,
  owner = null,
  signOut,
}: {
  lang: Lang;
  enabled: boolean;
  login: string | null;
  owner?: string | null;
  signOut: () => Promise<void>;
}) {
  const [leaving, startTransition] = useTransition();
  if (!enabled) return null;
  if (login === null) return <AccountSignIn lang={lang} />;
  const t = messages(lang);

  // Without JavaScript the form action works alone and the marks stay in the browser.
  const onSubmit = (event: FormEvent) => {
    if (owner === null) return;
    event.preventDefault();
    if (leaving) return;
    startTransition(async () => {
      await leaveMarks(owner);
      await signOut();
    });
  };

  return (
    <form className="account" action={signOut} onSubmit={onSubmit} aria-busy={leaving}>
      <span className="account-login">{login}</span>
      <button className="account-signout" type="submit">
        {t.account.signOut}
      </button>
    </form>
  );
}
