"use client";

import { ArrowUpToLine, ClipboardPaste, FilePlus, FileUp, Pencil, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { type Lang, messages } from "@/i18n/messages";
import { resumeHints } from "@/resume/hints";
import { setSessionResume, useSessionResume } from "@/resume/session";
import type { FoundSkill } from "@/skills/extract";

const HINT_GROUPS = [
  { key: "once", Icon: Pencil },
  { key: "raise", Icon: ArrowUpToLine },
  { key: "unmentioned", Icon: FilePlus },
  { key: "absent", Icon: Search },
] as const;

type Props = {
  lang: Lang;
  jobSkills: FoundSkill[];
  userSkills: string[];
  resume?: string | null;
};

export function ResumeHintsSection({ lang, jobSkills, userSkills, resume }: Props) {
  const t = messages(lang);
  const session = useSessionResume();
  const [pasting, setPasting] = useState(false);
  const [draft, setDraft] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [focusNext, setFocusNext] = useState<"paste" | "title" | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pasteRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const textareaId = useId();

  const propText = resume !== null && resume !== undefined && resume.trim() !== "" ? resume : "";
  const sessionText = session.trim() === "" ? "" : session;
  const text = propText !== "" ? propText : sessionText;
  const fromSession = propText === "" && sessionText !== "";

  useEffect(() => {
    if (pasting) textareaRef.current?.focus();
  }, [pasting]);

  // The control that had focus is gone once the block switches, so focus would fall to the body.
  useEffect(() => {
    if (focusNext === null || (focusNext === "paste") !== (text === "")) return;
    (focusNext === "paste" ? pasteRef : titleRef).current?.focus();
    setFocusNext(null);
  }, [focusNext, text]);

  if (jobSkills.length === 0) return null;

  const hints = text === "" ? null : resumeHints(text, jobSkills, userSkills);

  const readPdf = async (file: File | undefined) => {
    if (file === undefined) return;
    setReading(true);
    setError("");
    try {
      const { pdfText } = await import("@/skills/pdf-text");
      const found = await pdfText(new Uint8Array(await file.arrayBuffer()));
      if (found.trim() === "") setError(t.skills.pdfNoText);
      else {
        setSessionResume(found);
        setFocusNext("title");
      }
    } catch {
      setError(t.skills.pdfError);
    } finally {
      setReading(false);
    }
  };

  const compare = () => {
    if (draft.trim() === "") return;
    setSessionResume(draft);
    setDraft("");
    setPasting(false);
    setFocusNext("title");
  };

  const clearSession = () => {
    setSessionResume("");
    setDraft("");
    setPasting(false);
    setError("");
    setFocusNext("paste");
  };

  return (
    <section className="drawer-group hints">
      <h3 ref={titleRef} tabIndex={-1}>
        {t.hints.title}
      </h3>
      {text === "" ? (
        <>
          <p className="hints-intro">{t.hints.intro}</p>
          <div className="hints-actions">
            <button
              ref={pasteRef}
              className="btn-secondary"
              type="button"
              onClick={() => setPasting(true)}
            >
              <ClipboardPaste size={16} strokeWidth={1.75} aria-hidden />
              {t.hints.paste}
            </button>
            <label className="btn-secondary file-btn">
              <FileUp size={16} strokeWidth={1.75} aria-hidden />
              {t.hints.upload}
              <input
                className="visually-hidden"
                type="file"
                accept="application/pdf,.pdf"
                disabled={reading}
                onChange={(event) => {
                  void readPdf(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          {pasting && (
            <div className="hints-paste">
              <label className="flabel" htmlFor={textareaId}>
                {t.hints.textLabel}
              </label>
              <textarea
                ref={textareaRef}
                className="textarea"
                id={textareaId}
                value={draft}
                rows={6}
                onChange={(event) => setDraft(event.target.value)}
              />
              <div className="hints-actions">
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={draft.trim() === ""}
                  onClick={compare}
                >
                  {t.hints.compare}
                </button>
              </div>
            </div>
          )}
          <p className="helper">{t.hints.privacy}</p>
          {reading && <output className="helper">{t.skills.pdfReading}</output>}
          {error !== "" && (
            <p className="helper" role="alert">
              {error}
            </p>
          )}
        </>
      ) : hints !== null ? (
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
          {fromSession && (
            <button className="btn-secondary hints-replace" type="button" onClick={clearSession}>
              {t.hints.replace}
            </button>
          )}
        </>
      ) : null}
    </section>
  );
}
