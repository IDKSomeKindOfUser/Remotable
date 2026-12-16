import { LogIn } from "lucide-react";
import { type Lang, messages } from "@/i18n/messages";

/** Header part: a GitHub sign-in link, or the login with a sign-out button. Empty until set up. */
export function AccountControls({
  lang,
  enabled,
  login,
  signOut,
}: {
  lang: Lang;
  enabled: boolean;
  login: string | null;
  signOut: () => Promise<void>;
}) {
  if (!enabled) return null;
  const t = messages(lang);
  if (login === null) {
    return (
      <a className="account-signin" href="/auth/github" title={t.account.signInTitle}>
        <LogIn size={16} strokeWidth={1.75} aria-hidden />
        {t.account.signIn}
      </a>
    );
  }
  return (
    <form className="account" action={signOut}>
      <span className="account-login">{login}</span>
      <button className="account-signout" type="submit">
        {t.account.signOut}
      </button>
    </form>
  );
}
