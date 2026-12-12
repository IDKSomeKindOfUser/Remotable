"use client";

import { FileUp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SKILLS } from "@/skills/catalog";
import { normalizeSkill } from "@/skills/normalize";
import { skillsFromResume } from "@/skills/resume";
import { serializeUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

function saveSkills(skills: string[]): void {
  // biome-ignore lint/suspicious/noDocumentCookie: one plain cookie, the Cookie Store API is not in Safari.
  document.cookie = `${USER_SKILLS_COOKIE}=${serializeUserSkills(skills)}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
}

function merge(current: string[], found: string[]): { skills: string[]; added: number } {
  const added = found.filter((name) => !current.includes(name));
  return { skills: [...current, ...added], added: added.length };
}

function foundMessage(found: number, added: number, where: string): string {
  if (found === 0) return `No known skills found in ${where}.`;
  const skills = found === 1 ? "1 skill" : `${found} skills`;
  return `Found ${skills} in ${where}, ${added} new.`;
}

/**
 * The visitor's skills with an "Edit skills" dialog. Skills come from a pasted
 * resume, a PDF or one by one. The resume is read in the browser; only the
 * skill names are saved, in a cookie the page reads on the server.
 */
export function SkillsEditor({ skills }: { skills: string[] }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState(skills);
  const [resume, setResume] = useState("");
  const [skillInput, setSkillInput] = useState("");
  const [status, setStatus] = useState("");
  const [reading, setReading] = useState(false);
  const ids = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!mounted || dialog === null || "closedBy" in HTMLDialogElement.prototype) return;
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
  }, [mounted]);

  const open = () => {
    setDraft(skills);
    setResume("");
    setSkillInput("");
    setStatus("");
    dialogRef.current?.showModal();
  };

  const close = () => dialogRef.current?.close();

  const addFound = (found: string[], where: string) => {
    const next = merge(draft, found);
    setDraft(next.skills);
    setStatus(foundMessage(found.length, next.added, where));
  };

  const addOne = (event: FormEvent) => {
    event.preventDefault();
    const name = normalizeSkill(skillInput);
    if (name === null) {
      setStatus(`"${skillInput.trim()}" is not in our skill list.`);
      return;
    }
    addFound([name], "your entry");
    setSkillInput("");
  };

  const readPdf = async (file: File | undefined) => {
    if (file === undefined) return;
    setReading(true);
    setStatus("Reading the PDF…");
    try {
      const { pdfText } = await import("@/skills/pdf-text");
      const text = await pdfText(new Uint8Array(await file.arrayBuffer()));
      if (text === "") {
        setStatus("This PDF has no text, it may be a scan. Paste the resume text instead.");
      } else {
        addFound(skillsFromResume(text), "the PDF");
      }
    } catch {
      setStatus("Could not read this file. Check that it is a PDF.");
    } finally {
      setReading(false);
    }
  };

  const save = () => {
    saveSkills(draft);
    close();
    router.refresh();
  };

  const dialog = (
    <dialog
      ref={dialogRef}
      className="skills-dialog"
      aria-labelledby={`${ids}-title`}
      {...{ closedby: "any" }}
    >
      <div className="skills-dialog-head">
        <h2 className="skills-dialog-title" id={`${ids}-title`}>
          Your skills
        </h2>
        <button className="icon-btn" type="button" onClick={close} aria-label="Close">
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      {draft.length > 0 ? (
        <ul className="chips chips-edit">
          {draft.map((name) => (
            <li className="chip chip-fit" key={name}>
              {name}
              <button
                className="chip-remove"
                type="button"
                onClick={() => setDraft(draft.filter((skill) => skill !== name))}
                aria-label={`Remove ${name}`}
              >
                <X size={14} strokeWidth={2} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="helper">No skills yet. Add them from your resume or one by one.</p>
      )}

      <form className="skills-add" onSubmit={addOne}>
        <label className="flabel" htmlFor={`${ids}-skill`}>
          Add a skill
        </label>
        <div className="skills-row">
          <input
            className="text-input"
            id={`${ids}-skill`}
            list={`${ids}-catalog`}
            value={skillInput}
            onChange={(event) => setSkillInput(event.target.value)}
            placeholder="e.g. React"
            autoComplete="off"
          />
          <button className="btn-secondary" type="submit" disabled={skillInput.trim() === ""}>
            Add
          </button>
        </div>
        <datalist id={`${ids}-catalog`}>
          {SKILLS.map((skill) => (
            <option key={skill.name} value={skill.name} />
          ))}
        </datalist>
      </form>

      <div className="fgroup skills-resume">
        <label className="flabel" htmlFor={`${ids}-resume`}>
          Paste your resume
        </label>
        <textarea
          className="textarea"
          id={`${ids}-resume`}
          value={resume}
          onChange={(event) => setResume(event.target.value)}
          rows={5}
        />
        <div className="skills-row">
          <button
            className="btn-secondary"
            type="button"
            disabled={resume.trim() === ""}
            onClick={() => addFound(skillsFromResume(resume), "the text")}
          >
            Find skills
          </button>
          <label className="btn-secondary file-btn">
            <FileUp size={16} strokeWidth={1.75} aria-hidden />
            Upload PDF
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
        <p className="helper">Your resume stays in this browser. Only the skill names are saved.</p>
      </div>

      <output className="skills-status">{status}</output>

      <div className="skills-dialog-foot">
        <button className="btn-secondary" type="button" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" type="button" onClick={save}>
          Save skills
        </button>
      </div>
    </dialog>
  );

  return (
    <>
      {skills.length > 0 ? (
        <ul className="chips chips-user">
          {skills.map((name) => (
            <li className="chip" key={name}>
              {name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="helper">Add your skills to see which jobs fit you.</p>
      )}
      <button className="linkbtn" type="button" onClick={open}>
        {skills.length > 0 ? "Edit skills" : "Add skills"}
      </button>
      {mounted && createPortal(dialog, document.body)}
    </>
  );
}
