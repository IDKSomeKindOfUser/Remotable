"use client";

import { LogIn } from "lucide-react";
import { type Lang, messages } from "@/i18n/messages";
import { Tooltip } from "./tooltip";

export function AccountSignIn({ lang }: { lang: Lang }) {
  const { account } = messages(lang);
  return (
    <Tooltip label={account.signInTitle} className="account-tip">
      <a className="account-signin" href="/auth/github">
        <LogIn size={16} strokeWidth={1.75} aria-hidden />
        {account.signIn}
      </a>
    </Tooltip>
  );
}
