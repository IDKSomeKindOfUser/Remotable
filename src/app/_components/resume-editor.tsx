"use client";

import {
  ArrowLeft,
  ArrowUp,
  ArrowUpToLine,
  ChevronDown,
  CircleAlert,
  Download,
  Eye,
  FilePlus,
  FileText,
  List,
  LoaderCircle,
  Lock,
  Pencil,
  RotateCcw,
  Search,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Lang, messages } from "@/i18n/messages";
import { type ResumeBlock, resumeBlocks, resumeFileName } from "@/resume/document";
import { resumeDocx } from "@/resume/export-docx";
import { resumePdf } from "@/resume/export-pdf";
import { type ResumeHints, resumeHints } from "@/resume/hints";
import { resumeDraft, setResumeDraft } from "@/resume/session";
import type { FoundSkill } from "@/skills/extract";
import { companyInitial, toneClass } from "./format";

const HINT_GROUPS = [
  { key: "once", Icon: Pencil },
  { key: "raise", Icon: ArrowUpToLine },
  { key: "unmentioned", Icon: FilePlus },
  { key: "absent", Icon: Search },
] as const;

/** The four hint groups and the covered message, shared by the drawer block and the editor strip. */
export function ResumeHintGroups({ lang, hints }: { lang: Lang; hints: ResumeHints }) {
  const t = messages(lang);
  return (
    <>
      {HINT_GROUPS.map(({ key, Icon }) => {
        const list = hints[key];
        if (list.length === 0) return null;
        const copy = t.hints[key];
        return (
          <div className="hint" key={key}>
            <div>
              <h4>
                <Icon size={14} strokeWidth={1.75} aria-hidden />
                {copy.title}
              </h4>
              <p>{copy.explanation}</p>
            </div>
            <ul>
              {list.map((skill) => (
                <li key={skill.name}>
                  <span className="hint-skill">{skill.name}</span>
                  <span className="hint-tag">
                    {skill.required ? t.hints.required : t.hints.optional}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {HINT_GROUPS.every(({ key }) => hints[key].length === 0) && (
        <p className="helper">{t.hints.covered}</p>
      )}
    </>
  );
}

function sheetNodes(blocks: ResumeBlock[]): ReactNode[] {
  const nodes: ReactNode[] = [];
  const counts = new Map<string, number>();
  const keyFor = (prefix: string, value = "") => {
    const base = `${prefix}:${value}`;
    const next = (counts.get(base) ?? 0) + 1;
    counts.set(base, next);
    return `${base}:${next}`;
  };
  let bullets: { key: string; text: string }[] = [];
  let listKey = "";

  const flushBullets = () => {
    if (bullets.length === 0) return;
    nodes.push(
      <ul key={listKey}>
        {bullets.map((item) => (
          <li key={item.key}>{item.text}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  for (const block of blocks) {
    if (block.kind === "bullet") {
      if (bullets.length === 0) listKey = keyFor("list");
      bullets.push({ key: keyFor("bullet", block.text), text: block.text });
      continue;
    }
    flushBullets();
    if (block.kind === "space") {
      nodes.push(<div className="resume-gap" key={keyFor("gap")} aria-hidden />);
    } else if (block.kind === "name") {
      nodes.push(
        <h4 className="resume-name" key={keyFor("name", block.text)}>
          {block.text}
        </h4>,
      );
    } else if (block.kind === "heading") {
      nodes.push(
        <h5 className="resume-section" key={keyFor("heading", block.text)}>
          {block.text}
        </h5>,
      );
    } else {
      nodes.push(
        <p className="resume-paragraph" key={keyFor("paragraph", block.text)}>
          {block.text}
        </p>,
      );
    }
  }
  flushBullets();
  return nodes;
}

/** Longer than the anchor click: the browser starts the download before the URL is revoked. */
const REVOKE_URL_AFTER_MS = 1000;

type Props = {
  lang: Lang;
  jobSkills: FoundSkill[];
  userSkills: string[];
  original: string;
  company: string;
  jobTitle: string;
  onClose: () => void;
};

export function ResumeEditor({
  lang,
  jobSkills,
  userSkills,
  original,
  company,
  jobTitle,
  onClose,
}: Props) {
  const t = messages(lang);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const [text, setText] = useState(() => resumeDraft(original));
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  const ids = useId();
  const headingId = `${ids}-heading`;
  const textareaId = `${ids}-text`;
  const previewId = `${ids}-preview`;

  const trimmedCompany = company.trim();
  const heading = trimmedCompany === "" ? t.editor.ownHeading : t.editor.heading(company);
  const empty = text.trim() === "";
  const hints = resumeHints(text, jobSkills, userSkills);
  const blocks = useMemo(() => resumeBlocks(text), [text]);
  const sheet = useMemo(() => sheetNodes(blocks), [blocks]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (!dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const onCancel = (event: Event) => {
      event.preventDefault();
      if (dialog.open) dialog.close();
      onClose();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, [onClose]);

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onClose();
  };

  const changeText = (value: string) => {
    setText(value);
    setResumeDraft(original, value);
  };

  const restore = () => {
    setText(original);
    setResumeDraft(original, original);
    textareaRef.current?.focus();
  };

  const scrollToPreview = () => {
    const preview = previewRef.current;
    if (preview === null) return;
    preview.scrollIntoView({ block: "start" });
    preview.focus({ preventScroll: true });
  };

  const scrollToText = () => {
    const textarea = textareaRef.current;
    if (textarea === null) return;
    textarea.scrollIntoView({ block: "center" });
    textarea.focus({ preventScroll: true });
  };

  const download = async (kind: "pdf" | "docx") => {
    if (preparing) return;
    const blocks = resumeBlocks(text);
    setPreparing(true);
    setFailed(false);
    try {
      const blob = kind === "pdf" ? await resumePdf(blocks) : await resumeDocx(blocks);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = resumeFileName(blocks, kind);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), REVOKE_URL_AFTER_MS);
    } catch {
      setFailed(true);
    } finally {
      setPreparing(false);
    }
  };

  return createPortal(
    <dialog ref={dialogRef} className="resume-editor" aria-labelledby={headingId}>
      <div className="resume-editor-shell">
        <header className="editor-top">
          <button className="editor-back" type="button" onClick={close}>
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
            {t.editor.back}
          </button>
          <div className="editor-identity">
            {trimmedCompany !== "" && (
              <span className={`editor-mark ${toneClass(company)}`} aria-hidden>
                {companyInitial(company)}
              </span>
            )}
            <div className="editor-heading">
              <h2 className="editor-title" id={headingId}>
                {heading}
              </h2>
              <p className="editor-job">{jobTitle}</p>
            </div>
          </div>
        </header>

        <div className="editor-actions">
          <button
            className="btn-primary editor-action"
            type="button"
            disabled={preparing || empty}
            onClick={() => void download("pdf")}
          >
            <Download size={16} strokeWidth={1.75} aria-hidden />
            {t.editor.pdf}
          </button>
          <button
            className="btn-secondary editor-action"
            type="button"
            disabled={preparing || empty}
            onClick={() => void download("docx")}
          >
            <FileText size={16} strokeWidth={1.75} aria-hidden />
            {t.editor.docx}
          </button>
        </div>

        <div className="editor-notices">
          {preparing && (
            <output className="editor-notice">
              <LoaderCircle size={16} strokeWidth={1.75} aria-hidden />
              <span>{t.editor.preparing}</span>
            </output>
          )}
          {failed && (
            <div className="editor-notice editor-notice-error" role="alert">
              <CircleAlert size={16} strokeWidth={1.75} aria-hidden />
              <span>{t.editor.failed}</span>
            </div>
          )}
        </div>

        <div className="editor-body">
          {hints !== null && (
            <details className="editor-advice">
              <summary className="editor-advice-summary">
                <List size={16} strokeWidth={1.75} aria-hidden />
                <span>{t.hints.title}</span>
                <ChevronDown
                  className="editor-advice-chevron"
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden
                />
              </summary>
              <div className="editor-advice-body">
                <ResumeHintGroups lang={lang} hints={hints} />
              </div>
            </details>
          )}

          <div className="editor-columns">
            <section className="editor-write">
              <div className="editor-pane-bar">
                <label className="editor-bar-title" htmlFor={textareaId}>
                  {t.editor.text}
                </label>
                <button
                  className="editor-quiet editor-restore"
                  type="button"
                  aria-label={t.editor.restore}
                  onClick={restore}
                >
                  <RotateCcw size={15} strokeWidth={1.75} aria-hidden />
                  <span>{t.editor.restore}</span>
                </button>
              </div>
              <textarea
                ref={textareaRef}
                id={textareaId}
                className="editor-textarea"
                value={text}
                spellCheck={false}
                onChange={(event) => changeText(event.target.value)}
              />
              <div className="editor-note-row">
                <p className="editor-note">
                  <Lock size={15} strokeWidth={1.75} aria-hidden />
                  <span>{t.editor.note}</span>
                </p>
                <button
                  className="btn-secondary editor-switch editor-to-preview"
                  type="button"
                  onClick={scrollToPreview}
                >
                  <Eye size={16} strokeWidth={1.75} aria-hidden />
                  {t.editor.toPreview}
                </button>
              </div>
            </section>

            <section
              className="editor-read"
              ref={previewRef}
              tabIndex={-1}
              aria-labelledby={previewId}
            >
              <div className="editor-pane-bar">
                <h3 className="editor-bar-title" id={previewId}>
                  {t.editor.preview}
                </h3>
                <span className="editor-paper-meta">A4</span>
                <button
                  className="editor-quiet editor-switch editor-to-text"
                  type="button"
                  onClick={scrollToText}
                >
                  <ArrowUp size={15} strokeWidth={1.75} aria-hidden />
                  {t.editor.toText}
                </button>
              </div>
              <div className="editor-scroll">
                <div className="editor-paper-frame">
                  <article className="resume-paper">{sheet}</article>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
