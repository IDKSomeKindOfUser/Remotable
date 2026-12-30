"use client";

import {
  BriefcaseBusiness,
  Building2,
  Check,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  EyeOff,
  MapPin,
  Minus,
  Send,
  Wallet,
} from "lucide-react";
import { type MouseEvent, useRef, useState } from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import { workFormatOf } from "@/jobs/job";
import type { Verdict, VerdictResult } from "@/jobs/verdict";
import { composeLetter } from "@/letters/compose";
import { readDetails } from "@/letters/details";
import { unpackContact } from "@/letters/pack";
import type { LetterProfile } from "@/letters/template";
import type { Mark, MarkKind } from "@/marks/marks";
import { markStatusText } from "@/marks/use-marks";
import { countryName } from "./countries";
import {
  companyInitial,
  locationText,
  postedText,
  SOURCE_LABELS,
  salaryText,
  toneClass,
  workFormatText,
} from "./format";
import {
  ResumeReminder,
  sendHref,
  sendIcon,
  sendKindOf,
  sendLabel,
  writeToClipboard,
} from "./send-letter";
import { showToast } from "./toast";

export const VERDICT_ICONS: Record<Verdict, typeof CircleCheck> = {
  fit: CircleCheck,
  maybe: CircleDashed,
  no: CircleX,
};

const MISSING_LIMIT = 5;
const REASON_LIMIT = 2;
const MARK_KINDS: MarkKind[] = ["applied", "later", "hidden"];
const MARK_ICONS = { applied: Send, later: Clock, hidden: EyeOff };

type MarkActionsProps = {
  title: string;
  lang: Lang;
  mark?: Mark;
  onMark?: (kind: MarkKind) => void;
};

/** The three mark buttons under a card's source line or date line. */
export function MarkActions({ title, lang, mark, onMark }: MarkActionsProps) {
  const t = messages(lang).marks;
  return (
    // biome-ignore lint/a11y/useSemanticElements: the three mark buttons are a button group, not a form fieldset
    <div className="mark-actions" role="group" aria-label={t.group(title)}>
      {MARK_KINDS.map((kind) => {
        const pressed = mark?.kind === kind;
        const Icon = kind === "applied" && pressed ? Check : MARK_ICONS[kind];
        return (
          <button
            key={kind}
            type="button"
            className="mark-btn"
            data-mark={kind}
            aria-pressed={pressed}
            onClick={(event) => {
              event.currentTarget.focus();
              onMark?.(kind);
            }}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden />
            {t.actions[kind]}
          </button>
        );
      })}
    </div>
  );
}

/** The one main reason a job is not a fit: the country first, then the skills. */
function reasonText(result: VerdictResult, country: string, lang: Lang): string | null {
  const t = messages(lang).card;
  if (result.verdict === "fit") return null;
  if (result.countryBlocked) {
    return t.notEligible(countryName(country, lang) ?? country, country.toUpperCase());
  }
  const { matched, missingRequired, missingOptional } = result;
  const missing = missingRequired.length > 0 ? missingRequired : missingOptional;
  if (missing.length > 0) {
    return t.missing(missing.slice(0, REASON_LIMIT), Math.max(0, missing.length - REASON_LIMIT));
  }
  return matched.length === 0 ? t.noSkills : t.fewCore;
}

type Props = {
  item: FeedItem;
  country: string;
  lang: Lang;
  onOpen: (item: FeedItem, trigger: HTMLElement) => void;
  /** The signed-in user's details; absent for a visitor who keeps them in the browser. */
  profile?: LetterProfile;
  mark?: Mark;
  /** False means the mark was not saved. */
  onMark?: (item: FeedItem, kind: MarkKind) => unknown;
};

/** Company logo; the first letter shows when there is no logo or it fails to load. */
function CompanyMark({ company, logo }: { company: string; logo?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="mark card-mark" aria-hidden>
      {logo && !failed ? (
        // biome-ignore lint/performance/noImgElement: logos come from many hosts, Next image optimisation is not needed
        <img
          src={logo}
          alt=""
          width={52}
          height={52}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        companyInitial(company)
      )}
    </span>
  );
}

/** Link names for the other rows: the place, then the source and a number while they repeat. */
function variantNames(variants: FeedItem[], lang: Lang): string[] {
  const t = messages(lang);
  const repeated = (names: string[], name: string) =>
    names.indexOf(name) !== names.lastIndexOf(name);
  const places = variants.map(({ job }) => locationText(job.location, lang));
  const sourced = variants.map(({ job }, index) => {
    const place = places[index] ?? "";
    if (!repeated(places, place)) return place;
    const source = job.source === "company" ? t.card.viaCompany : SOURCE_LABELS[job.source];
    return `${place} · ${source}`;
  });
  return sourced.map((name, index) => {
    if (!repeated(sourced, name)) return name;
    return `${name} · ${sourced.slice(0, index + 1).filter((other) => other === name).length}`;
  });
}

/** One vacancy as a card: cover tone, verdict badge, mark, meta, chips, source. */
export function JobCard({ item, country, lang, onOpen, profile, mark, onMark }: Props) {
  const { job, result } = item;
  const t = messages(lang);
  const Icon = VERDICT_ICONS[result.verdict];
  const names = variantNames(item.variants ?? [], lang);
  const label = t.card[result.verdict];

  const shownMissing = result.missingRequired.slice(0, MISSING_LIMIT);
  const hiddenMissing = result.missingRequired.length - shownMissing.length;
  const salary = salaryText(job.salary, lang);
  const reason = reasonText(result, country, lang);
  const status = onMark !== undefined && mark !== undefined ? markStatusText(mark, lang) : null;
  const source =
    job.source === "company" ? t.card.viaCompany : t.card.via(SOURCE_LABELS[job.source]);

  const send = unpackContact(item.contact);
  const sendKind = sendKindOf(send);
  const applied = mark?.kind === "applied";
  const [sendHrefState, setSendHrefState] = useState("#");
  const [reminder, setReminder] = useState(false);
  const sendLink = useRef<HTMLAnchorElement>(null);
  const SendIcon = sendKind === null ? null : sendIcon(sendKind);

  const onSend = (event: MouseEvent<HTMLAnchorElement>) => {
    if (send === null || sendKind === null) {
      event.preventDefault();
      return;
    }
    const letter = composeLetter({
      job,
      result,
      country,
      profile: profile ?? readDetails(),
      description: send.spam,
    });
    const target = sendHref(send, sendKind, letter.subject);
    event.currentTarget.setAttribute("href", target);
    setSendHrefState(target);
    setReminder(true);
    void writeToClipboard(letter.body).then((ok) => {
      if (ok) showToast(sendKind === "email" ? t.send.mailToast : t.send.chatToast);
      else showToast(t.send.error, { error: true });
    });
  };

  return (
    <article className="job-card">
      <div className="card-skeleton" aria-hidden="true">
        <div className="sk-cover" />
        <div className="sk-mark" />
        <div className="sk-title" />
        <div className="sk-meta" />
        <div className="sk-chips">
          <span />
          <span />
          <span />
        </div>
      </div>
      <div
        className={`card-cover ${job.brandColor ? "card-cover-brand" : toneClass(job.company)}`}
        style={job.brandColor ? ({ "--brand": job.brandColor } as React.CSSProperties) : undefined}
      >
        <span className={`tag tag-${result.verdict}`}>
          <Icon size={16} strokeWidth={1.75} aria-hidden />
          {label}
        </span>
      </div>

      <div className="card-company">
        <CompanyMark company={job.company} logo={job.logo} />
        <span className="company-name">{job.company}</span>
      </div>

      <div className="card-body">
        <button
          type="button"
          className="card-open"
          aria-label={t.card.openWhy(job.title)}
          onClick={(event) => onOpen(item, event.currentTarget)}
        />

        <h2 className="job-title">
          <a href={job.url} target="_blank" rel="noopener noreferrer">
            {job.title}
          </a>
        </h2>

        <div className="meta">
          <span className="meta-item">
            <MapPin size={16} strokeWidth={1.75} aria-hidden />
            {locationText(job.location, lang)}
          </span>
          <span className="meta-item">
            <Building2 size={16} strokeWidth={1.75} aria-hidden />
            {workFormatText(workFormatOf(job), job.city, lang)}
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

        {reason !== null && (
          <p className={`card-reason card-reason-${result.verdict}`}>
            <Icon size={14} strokeWidth={1.75} aria-hidden />
            {reason}
          </p>
        )}

        <ul className="chips">
          {result.matched.map((skill) => (
            <li className="chip chip-fit" key={`have-${skill}`}>
              <Check size={14} strokeWidth={1.75} aria-hidden />
              {skill}
            </li>
          ))}
          {shownMissing.map((skill) => (
            <li className="chip chip-miss" key={`need-${skill}`}>
              <Minus size={14} strokeWidth={1.75} aria-hidden />
              {skill}
            </li>
          ))}
          {hiddenMissing > 0 && <li className="chip chip-more">{t.card.more(hiddenMissing)}</li>}
          {result.missingOptional.map((skill) => (
            <li className="chip chip-opt" key={`nice-${skill}`}>
              {skill}
            </li>
          ))}
        </ul>

        <p className="job-foot">
          {source}
          {status !== null && <span className="mark-status">{status}</span>}
        </p>

        {send !== null && sendKind !== null && SendIcon !== null && (
          <div className="send-box">
            <a
              ref={sendLink}
              className={`send-link ${applied ? "btn-secondary" : "btn-primary"}`}
              href={sendHrefState}
              {...(sendKind === "chat" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              onClick={onSend}
            >
              <SendIcon size={16} strokeWidth={1.75} aria-hidden />
              {sendLabel(lang, sendKind)}
            </a>
            <p className="helper send-hint">
              {sendKind === "email" ? t.send.mailHint : t.send.chatHint}
            </p>
            {reminder && (
              <ResumeReminder
                lang={lang}
                canApply={!applied && onMark !== undefined}
                onApply={() => {
                  if (applied || onMark === undefined) return;
                  // The list restores focus from the mark button if the card leaves it.
                  sendLink.current
                    ?.closest(".job-card")
                    ?.querySelector<HTMLElement>('[data-mark="applied"]')
                    ?.focus();
                  if (onMark(item, "applied") !== false) setReminder(false);
                }}
                onClose={() => {
                  sendLink.current?.focus();
                  setReminder(false);
                }}
              />
            )}
          </div>
        )}

        {onMark !== undefined && (
          <MarkActions
            title={job.title}
            lang={lang}
            mark={mark}
            onMark={(kind) => onMark(item, kind)}
          />
        )}

        {item.variants && item.variants.length > 0 && (
          <details className="card-variants">
            <summary>{t.card.variants(item.variants.length)}</summary>
            <ul>
              {item.variants.map((variant, index) => {
                const VariantIcon = VERDICT_ICONS[variant.result.verdict];
                const variantSalary = salaryText(variant.job.salary, lang);
                return (
                  <li key={`${variant.job.source}-${variant.job.externalId}`}>
                    <a href={variant.job.url} target="_blank" rel="noopener noreferrer">
                      {names[index]}
                    </a>
                    {variantSalary !== null && <span className="num">{variantSalary}</span>}
                    <span className={`tag tag-${variant.result.verdict}`}>
                      <VariantIcon size={16} strokeWidth={1.75} aria-hidden />
                      {t.card[variant.result.verdict]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
    </article>
  );
}
