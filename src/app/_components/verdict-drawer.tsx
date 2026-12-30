"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Check,
  CircleX,
  Clock,
  Copy,
  MapPin,
  Minus,
  Wallet,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { JobLanguage } from "@/jobs/job";
import { composeLetter } from "@/letters/compose";
import { readDetails } from "@/letters/details";
import { unpackContact } from "@/letters/pack";
import {
  contactsFromText,
  EMPTY_CONTACTS,
  type LetterContacts,
  type LetterProfile,
} from "@/letters/template";
import type { Mark, MarkKind } from "@/marks/marks";
import { cancelDialogClose, closeDialogAnimated } from "./close-animated";
import { countryName } from "./countries";
import {
  companyInitial,
  locationText,
  postedText,
  SOURCE_LABELS,
  salaryText,
  toneClass,
} from "./format";
import { VERDICT_ICONS } from "./job-card";
import { ResumeHintsSection } from "./resume-hints";
import {
  ResumeReminder,
  type SendKind,
  sendHref,
  sendIcon,
  sendKindOf,
  sendLabel,
  writeToClipboard,
} from "./send-letter";
import { Toast, useToast } from "./toast";
import { Tooltip } from "./tooltip";
import { useSheetDrag } from "./use-sheet-drag";
import { canViewTransition } from "./view-transition";

/** Longer than the slide-out transition of .drawer in globals.css. */
const CLEAR_AFTER_CLOSE_MS = 400;
const COPY_RESET_MS = 2000;

type Props = {
  item: FeedItem | null;
  country: string;
  lang: Lang;
  onClose: () => void;
  /** Closes the dialog; the list uses it to morph the drawer back into the card. */
  requestClose?: (dialog: HTMLDialogElement) => void;
  /** The signed-in user's details; absent for a visitor who keeps them in the browser. */
  details?: LetterProfile;
  /** The signed-in user's resume; a visitor's stays in tab memory. */
  resume?: string | null;
  /** Loads the posting text so the letter can repeat an anti-spam word. */
  loadDescription?: (source: string, externalId: string) => Promise<string | null>;
  /** Asks an external model for one extra paragraph of the letter. */
  improve?: (request: {
    source: string;
    externalId: string;
    skills: string[];
    about: string;
    country: string;
  }) => Promise<string | null>;
  mark?: Mark;
  onMark?: (item: FeedItem, kind: MarkKind) => unknown;
};

type Group = { heading: string; skills: string[]; mode: "fit" | "miss" | "opt" };

function VerdictBody({
  item,
  country,
  lang,
  titleId,
  close,
  details,
  resume,
  loadDescription,
  improve,
  mark,
  onMark,
}: {
  item: FeedItem;
  country: string;
  lang: Lang;
  titleId: string;
  close: () => void;
  details?: LetterProfile;
  resume?: string | null;
  loadDescription?: (source: string, externalId: string) => Promise<string | null>;
  improve?: Props["improve"];
  mark?: Mark;
  onMark?: (item: FeedItem, kind: MarkKind) => unknown;
}) {
  const { job, result } = item;
  const t = messages(lang);
  const letterId = useId();
  const mailHintId = useId();
  const [letter, setLetter] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [letterLang, setLetterLang] = useState<JobLanguage>("en");
  const [contacts, setContacts] = useState<LetterContacts>(EMPTY_CONTACTS);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(0);
  const [toast, showLocalToast, clearToast] = useToast();
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [improving, setImproving] = useState(false);
  const [improveUsed, setImproveUsed] = useState(false);
  const [improveAttempt, setImproveAttempt] = useState(0);
  const [improveFailed, setImproveFailed] = useState(false);
  const [sendHrefState, setSendHrefState] = useState("#");
  // Which link was clicked: the reminder opens next to it.
  const [sendReminder, setSendReminder] = useState<"top" | "letter" | null>(null);
  const sendLink = useRef<HTMLAnchorElement | null>(null);
  const send = unpackContact(item.contact);
  const sendKind = sendKindOf(send);
  const SendIcon = sendKind === null ? null : sendIcon(sendKind);
  const applied = mark?.kind === "applied";

  const clearCopyTimer = () => {
    if (copyTimer.current === null) return;
    clearTimeout(copyTimer.current);
    copyTimer.current = null;
  };

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    };
  }, []);

  const writeLetter = async () => {
    setLoading(true);
    setLoadFailed(false);
    setLoadAttempt((attempt) => attempt + 1);
    clearCopyTimer();
    setCopied(false);
    setCopyError(0);
    clearToast();
    setImproveUsed(false);
    setImproveFailed(false);
    let description: string | undefined;
    let foundContacts: LetterContacts = EMPTY_CONTACTS;
    if (loadDescription !== undefined) {
      try {
        description = (await loadDescription(job.source, job.externalId)) ?? undefined;
        if (description !== undefined) foundContacts = contactsFromText(description);
      } catch {
        setLoadFailed(true);
      }
    }
    const profile = details ?? readDetails();
    const composed = composeLetter({ job, result, profile, country, description });
    setContacts(foundContacts);
    setSubject(composed.subject);
    setLetterLang(composed.lang);
    setLetter(composed.body);
    setLoading(false);
  };

  const copyLetter = async () => {
    if (letter === null) return;
    try {
      await navigator.clipboard.writeText(letter);
      clearCopyTimer();
      setCopied(true);
      setCopyError(0);
      showLocalToast(t.drawer.letterCopied);
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null;
        setCopied(false);
      }, COPY_RESET_MS);
    } catch {
      clearCopyTimer();
      setCopied(false);
      setCopyError((attempt) => attempt + 1);
    }
  };

  const onSend = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (send === null || sendKind === null) {
      event.preventDefault();
      return;
    }
    let outgoing: { subject: string; body: string };
    if (letter !== null && subject !== null) {
      outgoing = { subject, body: letter };
    } else {
      const composed = composeLetter({
        job,
        result,
        country,
        profile: details ?? readDetails(),
        description: send.spam,
      });
      outgoing = { subject: composed.subject, body: composed.body };
    }
    const target = sendHref(send, sendKind, outgoing.subject);
    event.currentTarget.setAttribute("href", target);
    setSendHrefState(target);
    sendLink.current = event.currentTarget;
    afterSend(sendKind, outgoing.body, "top");
  };

  const afterSend = (kind: SendKind, body: string, place: "top" | "letter") => {
    setSendReminder(place);
    void writeToClipboard(body).then((ok) => {
      if (ok) showLocalToast(kind === "email" ? t.send.mailToast : t.send.chatToast);
      else showLocalToast(t.send.error, { error: true });
    });
  };

  const onLetterLink = (event: ReactMouseEvent<HTMLAnchorElement>, kind: SendKind) => {
    if (letter === null) return;
    sendLink.current = event.currentTarget;
    afterSend(kind, letter, "letter");
  };

  const reminderAt = (place: "top" | "letter") =>
    sendReminder === place && (
      <ResumeReminder
        lang={lang}
        canApply={!applied && onMark !== undefined}
        onApply={() => {
          if (applied || onMark === undefined) return;
          sendLink.current?.focus();
          if (onMark(item, "applied") !== false) setSendReminder(null);
        }}
        onClose={() => {
          sendLink.current?.focus();
          setSendReminder(null);
        }}
      />
    );

  const improveLetter = async () => {
    if (letter === null || improve === undefined) return;
    setImproving(true);
    setImproveFailed(false);
    setImproveAttempt((attempt) => attempt + 1);
    try {
      const paragraph = await improve({
        source: job.source,
        externalId: job.externalId,
        skills: result.matched,
        about: (details ?? readDetails()).about,
        country,
      });
      if (paragraph === null) {
        setImproveFailed(true);
      } else {
        setLetter((current) => {
          if (current === null) return current;
          const parts = current.split("\n\n");
          return [...parts.slice(0, 2), paragraph, ...parts.slice(2)].join("\n\n");
        });
        setImproveUsed(true);
      }
    } catch {
      setImproveFailed(true);
    } finally {
      setImproving(false);
    }
  };
  const Icon = VERDICT_ICONS[result.verdict];
  const label = t.card[result.verdict];
  const salary = salaryText(job.salary, lang);
  const blockedCountry = countryName(country, lang) ?? country;
  const have = result.matched.length;
  const total = have + result.missingRequired.length + result.missingOptional.length;
  const mailtoHref =
    contacts.email === null || letter === null || subject === null
      ? null
      : `mailto:${encodeURIComponent(contacts.email).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=`;
  const telegramHref =
    contacts.telegram === null ? null : `https://t.me/${contacts.telegram.slice(1)}`;
  // A link back to the posting repeats the main button of the panel.
  const applyUrl =
    contacts.applyUrl !== null && URL.parse(contacts.applyUrl)?.host !== URL.parse(job.url)?.host
      ? contacts.applyUrl
      : null;
  const hasContacts =
    letter !== null && (mailtoHref !== null || telegramHref !== null || applyUrl !== null);

  const groups: Group[] = [
    { heading: t.drawer.youHave, skills: result.matched, mode: "fit" },
    { heading: t.drawer.missingRequired, skills: result.missingRequired, mode: "miss" },
    { heading: t.drawer.missingOptional, skills: result.missingOptional, mode: "opt" },
  ];

  return (
    <>
      <div className="drawer-grab" aria-hidden />

      <div
        className={`drawer-cover ${job.brandColor ? "card-cover-brand" : toneClass(job.company)}`}
        style={job.brandColor ? ({ "--brand": job.brandColor } as React.CSSProperties) : undefined}
      >
        <button type="button" className="drawer-back" onClick={close}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
          {t.drawer.back}
        </button>
        <Tooltip label={t.drawer.close} className="drawer-close-wrap">
          <button
            type="button"
            className="drawer-close"
            onClick={close}
            aria-label={t.drawer.close}
          >
            <X size={18} strokeWidth={1.75} aria-hidden />
          </button>
        </Tooltip>
      </div>

      <span className="mark drawer-mark" aria-hidden>
        {companyInitial(job.company)}
      </span>

      <div className="drawer-body">
        <h2 className="drawer-title" id={titleId}>
          {job.title}
        </h2>
        <p className="drawer-company">{job.company}</p>

        <div className="meta">
          <span className="meta-item">
            <MapPin size={16} strokeWidth={1.75} aria-hidden />
            {locationText(job.location, lang)}
          </span>
          {job.seniority.length > 0 && (
            <span className="meta-item">
              <BriefcaseBusiness size={16} strokeWidth={1.75} aria-hidden />
              {job.seniority.join(" / ")}
            </span>
          )}
          {salary !== null && (
            <span className="meta-item">
              <Wallet size={16} strokeWidth={1.75} aria-hidden />
              <span className="num">{salary}</span>
            </span>
          )}
          <span className="meta-item">
            <Clock size={16} strokeWidth={1.75} aria-hidden />
            {postedText(job.publishedAt, lang)}
          </span>
        </div>

        <div className="drawer-actions">
          <div className="drawer-verdict">
            {total > 0 && (
              <span
                className={`skill-ring skill-ring-${result.verdict}`}
                role="img"
                aria-label={t.drawer.skillRing(have, total)}
                data-total={total}
                style={{ "--n": have, "--to": (have / total) * 100 } as CSSProperties}
              />
            )}
            <div className="drawer-verdict-text">
              <span className={`tag tag-${result.verdict}`}>
                <Icon size={16} strokeWidth={1.75} aria-hidden />
                {label}
              </span>
              {total > 0 && (
                <span className="skill-ring-caption" aria-hidden>
                  {t.drawer.skillRingCaption}
                </span>
              )}
            </div>
          </div>
          <a
            className={`${sendKind === null ? "btn-primary" : "btn-secondary"} source-link`}
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {job.source === "company"
              ? t.drawer.openOnCompany
              : t.drawer.openOn(SOURCE_LABELS[job.source])}
            <ArrowUpRight className="source-arrow" size={16} strokeWidth={1.75} aria-hidden />
          </a>
          {send !== null && sendKind !== null && SendIcon !== null && (
            <div className="drawer-send">
              <a
                className={`drawer-send-link ${applied ? "btn-secondary" : "btn-primary"}`}
                href={sendHrefState}
                {...(sendKind === "chat" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                onClick={onSend}
              >
                <SendIcon size={16} strokeWidth={1.75} aria-hidden />
                {sendLabel(lang, sendKind)}
              </a>
              <p className="drawer-send-address">{send.email ?? send.telegram}</p>
              <p className="helper drawer-send-hint">
                {sendKind === "email" ? t.send.mailHint : t.send.chatHint}
              </p>
              {reminderAt("top")}
            </div>
          )}
        </div>

        {groups.map((group) =>
          group.skills.length === 0 ? null : (
            <section className="drawer-group" key={group.heading}>
              <h3>{group.heading}</h3>
              <ul className="chips">
                {group.skills.map((skill) => (
                  <li className={`chip chip-${group.mode}`} key={`${group.mode}-${skill}`}>
                    {group.mode === "fit" && <Check size={14} strokeWidth={1.75} aria-hidden />}
                    {group.mode === "miss" && <Minus size={14} strokeWidth={1.75} aria-hidden />}
                    {skill}
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}

        <ResumeHintsSection
          lang={lang}
          jobSkills={job.skills}
          userSkills={result.matched}
          resume={resume}
          company={job.company}
          jobTitle={job.title}
        />

        <section className="drawer-group">
          <h3>{t.drawer.location}</h3>
          <p className="drawer-location">{locationText(job.location, lang)}</p>
          {result.countryBlocked && (
            <p className="blocked">
              <CircleX size={14} strokeWidth={1.75} aria-hidden />
              {t.drawer.notEligible(blockedCountry)}
            </p>
          )}
        </section>

        <section className="drawer-group drawer-letter">
          <h3>{t.drawer.coverLetter}</h3>
          <button
            className="btn-secondary"
            type="button"
            disabled={loading || improving}
            onClick={() => void writeLetter()}
          >
            {t.drawer.coverLetter}
          </button>
          {loadFailed && (
            <p key={loadAttempt} className="helper shake" role="alert">
              {t.drawer.letterLoadFailed}
            </p>
          )}
          {letter !== null && (
            <div className="drawer-letter-box">
              <div className="drawer-letter-inner">
                <label className="flabel" htmlFor={letterId}>
                  {t.drawer.letterText}
                </label>
                <textarea
                  className="textarea"
                  id={letterId}
                  value={letter}
                  rows={12}
                  onChange={(event) => setLetter(event.target.value)}
                />
                <div className="drawer-letter-actions">
                  <button
                    className="btn-secondary btn-copy"
                    type="button"
                    data-copied={copied ? "true" : undefined}
                    onClick={() => void copyLetter()}
                  >
                    <span className="copy-icon" aria-hidden>
                      <Copy className="copy-icon-copy" size={16} strokeWidth={1.75} aria-hidden />
                      <Check className="copy-icon-check" size={16} strokeWidth={1.75} aria-hidden />
                    </span>
                    <span className="copy-label">
                      <span className="copy-label-sizer" aria-hidden>
                        {t.drawer.copyLetter}
                      </span>
                      <span key={copied ? "copied" : "copy"} className="copy-label-text">
                        {copied ? t.drawer.copied : t.drawer.copyLetter}
                      </span>
                    </span>
                  </button>
                  {improve !== undefined && letterLang !== "ru" && (
                    <button
                      className="btn-secondary"
                      type="button"
                      disabled={loading || improving || improveUsed}
                      onClick={() => void improveLetter()}
                    >
                      {t.drawer.improve}
                    </button>
                  )}
                </div>
                {hasContacts && (
                  <div className="drawer-letter-actions" style={{ marginTop: 8 }}>
                    {mailtoHref !== null && (
                      <a
                        className="btn-secondary"
                        href={mailtoHref}
                        aria-describedby={mailHintId}
                        onClick={(event) => onLetterLink(event, "email")}
                      >
                        {t.drawer.write} {contacts.email}
                      </a>
                    )}
                    {telegramHref !== null && (
                      <a
                        className="btn-secondary"
                        href={telegramHref}
                        onClick={(event) => onLetterLink(event, "chat")}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {contacts.telegram}
                      </a>
                    )}
                    {applyUrl !== null && (
                      <a
                        className="btn-secondary"
                        href={applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t.drawer.apply}
                      </a>
                    )}
                  </div>
                )}
                {hasContacts && mailtoHref !== null && (
                  <p className="helper" id={mailHintId}>
                    {t.send.mailHint}
                  </p>
                )}
                {reminderAt("letter")}
                {copyError > 0 && (
                  <p key={`copy-${copyError}`} className="helper shake" role="alert">
                    {t.drawer.copyFailed}
                  </p>
                )}
                {improve !== undefined && letterLang !== "ru" && (
                  <>
                    <p className="helper">{t.drawer.improveWarning}</p>
                    <output className={`helper${improving ? " shimmer" : ""}`}>
                      {improving ? t.drawer.improving : ""}
                    </output>
                    {improveFailed && (
                      <p key={`improve-${improveAttempt}`} className="helper shake" role="alert">
                        {t.drawer.improveFailed}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <Toast message={toast} />
    </>
  );
}

export function VerdictDrawer({
  item,
  country,
  lang,
  onClose,
  requestClose,
  details,
  resume,
  loadDescription,
  improve,
  mark,
  onMark,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetDrag = useSheetDrag();
  const titleId = useId();
  // The last opened job stays in the panel while it slides out, then it is cleared.
  const [shown, setShown] = useState(item);
  if (item !== null && item !== shown) setShown(item);

  useEffect(() => {
    if (item !== null) return;
    const timer = setTimeout(() => setShown(null), CLEAR_AFTER_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (item !== null) {
      cancelDialogClose(dialog);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      closeDialogAnimated(dialog);
    }
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const onDialogClose = () => onClose();
    dialog.addEventListener("close", onDialogClose);
    return () => dialog.removeEventListener("close", onDialogClose);
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const onCancel = (event: Event) => {
      event.preventDefault();
      if (requestClose !== undefined && canViewTransition()) requestClose(dialog);
      else closeDialogAnimated(dialog);
    };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, [requestClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || "closedBy" in HTMLDialogElement.prototype) return;
    // Light dismiss for browsers without closedby: a click on the backdrop closes the dialog.
    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const inside =
        box.top <= event.clientY &&
        event.clientY <= box.bottom &&
        box.left <= event.clientX &&
        event.clientX <= box.right;
      if (!inside) closeDialogAnimated(dialog);
    };
    dialog.addEventListener("click", onClick);
    return () => dialog.removeEventListener("click", onClick);
  }, []);

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (requestClose === undefined || !canViewTransition()) closeDialogAnimated(dialog);
    else requestClose(dialog);
  };

  return (
    <dialog
      ref={dialogRef}
      className="drawer"
      aria-labelledby={shown === null ? undefined : titleId}
      {...{ closedby: "any" }}
      {...sheetDrag}
    >
      {shown !== null && (
        <VerdictBody
          key={`${shown.job.source}-${shown.job.externalId}`}
          item={shown}
          country={country}
          lang={lang}
          titleId={titleId}
          close={close}
          details={details}
          resume={resume}
          loadDescription={loadDescription}
          improve={improve}
          mark={mark}
          onMark={onMark}
        />
      )}
    </dialog>
  );
}
