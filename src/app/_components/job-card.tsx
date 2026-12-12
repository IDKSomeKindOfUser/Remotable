"use client";

import {
  BriefcaseBusiness,
  Check,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  MapPin,
  Minus,
  Wallet,
} from "lucide-react";
import type { FeedItem } from "@/jobs/feed";
import type { Verdict } from "@/jobs/verdict";
import { countryName } from "./countries";
import {
  companyInitial,
  locationText,
  postedText,
  SOURCE_LABELS,
  salaryText,
  toneClass,
} from "./format";

export const VERDICTS: Record<Verdict, { label: string; Icon: typeof CircleCheck }> = {
  fit: { label: "You fit", Icon: CircleCheck },
  maybe: { label: "Worth a try", Icon: CircleDashed },
  no: { label: "Not a fit", Icon: CircleX },
};

const MISSING_LIMIT = 5;

type Props = {
  item: FeedItem;
  country: string;
  onOpen: (item: FeedItem, trigger: HTMLElement) => void;
};

/** One vacancy as a card: cover tone, verdict badge, mark, meta, chips, source. */
export function JobCard({ item, country, onOpen }: Props) {
  const { job, result } = item;
  const { label, Icon } = VERDICTS[result.verdict];

  const shownMissing = result.missingRequired.slice(0, MISSING_LIMIT);
  const hiddenMissing = result.missingRequired.length - shownMissing.length;
  const salary = salaryText(job.salary);
  const blockedCountry = countryName(country) ?? country;

  return (
    <article className="job-card">
      <div className={`card-cover ${toneClass(job.company)}`}>
        <span className={`tag tag-${result.verdict}`}>
          <Icon size={16} strokeWidth={1.75} aria-hidden />
          {label}
        </span>
      </div>

      <div className="card-company">
        <span className="mark card-mark" aria-hidden>
          {companyInitial(job.company)}
        </span>
        <span className="company-name">{job.company}</span>
      </div>

      <div className="card-body">
        <button
          type="button"
          className="card-open"
          aria-label={`Why this verdict: ${job.title}`}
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
            {locationText(job.location)}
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
            {postedText(job.publishedAt)}
          </span>
        </div>

        {result.countryBlocked && (
          <p className="blocked">
            <CircleX size={14} strokeWidth={1.75} aria-hidden />
            {blockedCountry} not eligible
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
          {hiddenMissing > 0 && <li className="chip chip-more">+{hiddenMissing} more</li>}
          {result.missingOptional.map((skill) => (
            <li className="chip chip-opt" key={`nice-${skill}`}>
              {skill}
            </li>
          ))}
        </ul>

        <p className="job-foot">via {SOURCE_LABELS[job.source]}</p>
      </div>
    </article>
  );
}
