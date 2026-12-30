"use client";

import { Mail, MessageCircle, Paperclip } from "lucide-react";
import { type Lang, messages } from "@/i18n/messages";
import type { SendContacts } from "@/jobs/feed";
import { fitMailLink, mailLink } from "@/letters/send";

export type SendKind = "email" | "chat";

/** Email wins when a vacancy lists both an email and a Telegram contact. */
export function sendKindOf(send: SendContacts | null): SendKind | null {
  if (send === null) return null;
  if (send.email !== null) return "email";
  if (send.telegram !== null) return "chat";
  return null;
}

export function sendLabel(lang: Lang, kind: SendKind): string {
  const t = messages(lang).send;
  return kind === "email" ? t.email : t.chat;
}

export function sendIcon(kind: SendKind): typeof Mail {
  return kind === "email" ? Mail : MessageCircle;
}

export function sendHref(
  send: SendContacts,
  kind: SendKind,
  subject: string,
  body: string,
): string {
  if (kind === "email" && send.email !== null)
    return fitMailLink(mailLink(send.email, subject, body));
  if (kind === "chat" && send.telegram !== null) {
    const handle = send.telegram.startsWith("@") ? send.telegram.slice(1) : send.telegram;
    return `https://t.me/${handle}`;
  }
  return "#";
}

/** What to say after the letter is copied; an email link without a body asks to paste it. */
export function copiedText(lang: Lang, kind: SendKind, href: string): string {
  const t = messages(lang).send;
  if (kind === "chat") return t.chatToast;
  return href.endsWith("&body=") ? t.longMailToast : t.mailToast;
}

/** Writes text to the clipboard; false when the browser refuses or has no clipboard. */
export async function writeToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

type ReminderProps = {
  lang: Lang;
  /** False without a mark handler or when the vacancy is already marked applied. */
  canApply: boolean;
  onApply: () => void;
  onClose: () => void;
};

/** The reminder under a send link: attach the resume, then optionally mark the job applied. */
export function ResumeReminder({ lang, canApply, onApply, onClose }: ReminderProps) {
  const t = messages(lang).send;
  return (
    <div className="send-reminder">
      <p className="send-reminder-lead">
        <Paperclip size={16} strokeWidth={1.75} aria-hidden />
        <strong>{t.resume}</strong>
      </p>
      {canApply && (
        <div className="send-reminder-ask">
          <span className="send-reminder-question">{t.question}</span>
          <button type="button" className="btn-secondary send-reminder-yes" onClick={onApply}>
            {t.yes}
          </button>
        </div>
      )}
      <button type="button" className="linkbtn send-reminder-no" onClick={onClose}>
        {t.no}
      </button>
    </div>
  );
}
