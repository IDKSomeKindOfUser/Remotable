"use client";

import {
  ArrowLeft,
  BriefcaseBusiness,
  Check,
  CircleX,
  Clock,
  MapPin,
  Minus,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { FeedItem } from "@/jobs/feed";
import { countryName } from "./countries";
import {
  companyInitial,
  locationText,
  postedText,
  SOURCE_LABELS,
  salaryText,
  toneClass,
} from "./format";
import { VERDICTS } from "./job-card";

type Props = { item: FeedItem | null; country: string; onClose: () => void };

type Group = { heading: string; skills: string[]; mode: "fit" | "miss" | "opt" };

function VerdictBody({
  item,
  country,
  titleId,
  close,
}: {
  item: FeedItem;
  country: string;
  titleId: string;
  close: () => void;
}) {
  const { job, result } = item;
  const { label, Icon } = VERDICTS[result.verdict];
  const salary = salaryText(job.salary);
  const blockedCountry = countryName(country) ?? country;

  const groups: Group[] = [
    { heading: "You have", skills: result.matched, mode: "fit" },
    { heading: "Missing, required", skills: result.missingRequired, mode: "miss" },
    { heading: "Missing, nice to have", skills: result.missingOptional, mode: "opt" },
  ];

  return (
    <>
      <div className={`drawer-cover ${toneClass(job.company)}`}>
        <button type="button" className="drawer-back" onClick={close}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
          Back
        </button>
        <button type="button" className="drawer-close" onClick={close} aria-label="Close">
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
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

        <div className="drawer-actions">
          <span className={`tag tag-${result.verdict}`}>
            <Icon size={16} strokeWidth={1.75} aria-hidden />
            {label}
          </span>
          <a className="btn-primary" href={job.url} target="_blank" rel="noopener noreferrer">
            Open on {SOURCE_LABELS[job.source]}
          </a>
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

        <section className="drawer-group">
          <h3>Location</h3>
          <p className="drawer-location">{locationText(job.location)}</p>
          {result.countryBlocked && (
            <p className="blocked">
              <CircleX size={14} strokeWidth={1.75} aria-hidden />
              {blockedCountry} not eligible
            </p>
          )}
        </section>
      </div>
    </>
  );
}

export function VerdictDrawer({ item, country, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (item !== null) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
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
      if (!inside) dialog.close();
    };
    dialog.addEventListener("click", onClick);
    return () => dialog.removeEventListener("click", onClick);
  }, []);

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      className="drawer"
      aria-labelledby={item === null ? undefined : titleId}
      {...{ closedby: "any" }}
    >
      {item !== null && (
        <VerdictBody item={item} country={country} titleId={titleId} close={close} />
      )}
    </dialog>
  );
}
