import { type Lang, messages } from "@/i18n/messages";
import { AccountSignIn } from "./account-sign-in";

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
  if (login === null) return <AccountSignIn lang={lang} />;
  const t = messages(lang);
  return (
    <form className="account" action={signOut}>
      <span className="account-login">{login}</span>
      <button className="account-signout" type="submit">
        {t.account.signOut}
      </button>
    </form>
  );
}
