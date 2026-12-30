"use client";

import { FileUp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type DragEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Lang, messages } from "@/i18n/messages";
import {
  ABOUT_MAX,
  clearDetails,
  EMPTY_DETAILS,
  readDetails,
  withGithub,
  writeDetails,
} from "@/letters/details";
import type { LetterProfile } from "@/letters/template";
import { forgetMarks } from "@/marks/account";
import { sessionResume, setSessionResume } from "@/resume/session";
import { SKILLS } from "@/skills/catalog";
import { normalizeSkill } from "@/skills/normalize";
import { skillsFromResume } from "@/skills/resume";
import { serializeUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";
import { cancelDialogClose, closeDialogAnimated } from "./close-animated";
import { showToast } from "./toast";
import { Tooltip } from "./tooltip";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

function saveSkills(skills: string[]): void {
  // biome-ignore lint/suspicious/noDocumentCookie: one plain cookie, the Cookie Store API is not in Safari.
  document.cookie = `${USER_SKILLS_COOKIE}=${serializeUserSkills(skills)}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
}

function hasFiles(transfer: DataTransfer | null | undefined): boolean {
  if (!transfer) return false;
  const types = Array.from(transfer.types ?? []);
  return types.includes("Files") || (transfer.files?.length ?? 0) > 0;
}

function merge(current: string[], found: string[]): { skills: string[]; added: number } {
  const added = found.filter((name) => !current.includes(name));
  return { skills: [...current, ...added], added: added.length };
}

/** Present when the visitor is signed in: the saved resume and the account actions. */
export type SkillsAccount = {
  resume: string | null;
  details?: LetterProfile;
  /** Version of the saved profile, used to detect edits from another tab or device. */
  version?: string | null;
  /** GitHub username the visitor signed in with. */
  login?: string;
  onSave: (profile: {
    skills: string[];
    resume: string | null;
    details?: LetterProfile;
    version?: string | null;
  }) => Promise<boolean | "conflict">;
  onDelete: () => Promise<void>;
};

/**
 * The visitor's skills with an "Edit skills" dialog. Skills come from a pasted
 * resume, a PDF or one by one. The resume is read in the browser. Skill names
 * are saved in a cookie the page reads on the server; a signed-in user also
 * saves skills and the resume text to the account.
 */
export function SkillsEditor({
  lang,
  skills,
  account,
}: {
  lang: Lang;
  skills: string[];
  account?: SkillsAccount;
}) {
  const t = messages(lang);
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState(skills);
  const [resume, setResume] = useState("");
  const [fields, setFields] = useState<LetterProfile>(EMPTY_DETAILS);
  const [skillInput, setSkillInput] = useState("");
  const [skillInvalid, setSkillInvalid] = useState(false);
  const [skillShake, setSkillShake] = useState(false);
  const [countChanged, setCountChanged] = useState(false);
  const [status, setStatus] = useState("");
  const [openedVersion, setOpenedVersion] = useState<string | null | undefined>(undefined);
  const [conflict, setConflict] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const deleteRef = useRef<HTMLDivElement>(null);
  const ids = useId();
  const statusId = `${ids}-status`;
  const statusRef = useRef<HTMLOutputElement>(null);

  useEffect(() => setMounted(true), []);

  // Toggled by hand: a rewritten className would drop `is-closing` in the middle of the exit.
  useEffect(() => {
    dialogRef.current?.classList.toggle("is-deleting", deleting);
  }, [deleting]);

  // A long dialog scrolls, so a new message could otherwise stay out of sight.
  useEffect(() => {
    if (status !== "") statusRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [status]);

  // The delete block sits at the end of a long dialog and grows when opened.
  useEffect(() => {
    if (confirmDelete || deleteFailed) deleteRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [confirmDelete, deleteFailed]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!mounted || dialog === null) return;
    const onCancel = (event: Event) => {
      event.preventDefault();
      closeDialogAnimated(dialog);
    };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, [mounted]);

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
      if (!inside) closeDialogAnimated(dialog);
    };
    dialog.addEventListener("click", onClick);
    return () => dialog.removeEventListener("click", onClick);
  }, [mounted]);

  const open = () => {
    setDraft(skills);
    setResume(account ? (account.resume ?? "") : sessionResume());
    const details = account?.details ?? readDetails();
    setFields(account?.login ? withGithub(details, account.login) : details);
    setConfirmDelete(false);
    setDeleteFailed(false);
    setSkillInput("");
    setSkillInvalid(false);
    setSkillShake(false);
    setCountChanged(false);
    setStatus("");
    setOpenedVersion(account?.version);
    setConflict(false);
    setDragging(false);
    const dialog = dialogRef.current;
    if (dialog !== null) {
      cancelDialogClose(dialog);
      dialog.classList.remove("is-closing");
      if (!dialog.open) dialog.showModal();
    }
    document.getElementById(`${ids}-skill`)?.focus();
  };

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog !== null) closeDialogAnimated(dialog);
  };

  const updateDraft = (next: string[]) => {
    if (next.length !== draft.length) setCountChanged(true);
    setDraft(next);
  };

  const addFound = (found: string[], where: string) => {
    const next = merge(draft, found);
    updateDraft(next.skills);
    setStatus(
      found.length === 0
        ? t.skills.notFound(where)
        : t.skills.found(found.length, next.added, where),
    );
  };

  const addOne = (event: FormEvent) => {
    event.preventDefault();
    // The dialog is a portal inside the feed form: React would bubble the submit there.
    event.stopPropagation();
    const name = normalizeSkill(skillInput);
    if (name === null) {
      setStatus(t.skills.notInList(skillInput.trim()));
      setSkillInvalid(true);
      setSkillShake(true);
      return;
    }
    setSkillInvalid(false);
    setSkillShake(false);
    addFound([name], t.skills.whereEntry);
    setSkillInput("");
  };

  const readPdf = async (file: File | undefined) => {
    if (file === undefined) return;
    setReading(true);
    setStatus(t.skills.pdfReading);
    try {
      const { pdfText } = await import("@/skills/pdf-text");
      const text = await pdfText(new Uint8Array(await file.arrayBuffer()));
      if (text === "") {
        setStatus(t.skills.pdfNoText);
      } else {
        if (account) setResume(text);
        else setSessionResume(text);
        addFound(skillsFromResume(text), t.skills.wherePdf);
      }
    } catch {
      setStatus(t.skills.pdfError);
    } finally {
      setReading(false);
    }
  };

  const save = async (overwrite = false) => {
    if (account) {
      setSaving(true);
      const hasDetails =
        account.details !== undefined ||
        fields.name.trim() !== "" ||
        fields.about.trim() !== "" ||
        fields.github.trim() !== "" ||
        fields.portfolio.trim() !== "";
      const version = overwrite ? account.version : openedVersion;
      const saved = await account
        .onSave({
          skills: draft,
          resume: resume.trim() === "" ? null : resume,
          ...(hasDetails ? { details: fields } : {}),
          ...(version === undefined ? {} : { version }),
        })
        .catch(() => false);
      setSaving(false);
      if (saved === "conflict") {
        setConflict(true);
        setStatus(t.account.conflict);
        router.refresh();
        return;
      }
      if (!saved) {
        setStatus(t.account.saveFailed);
        return;
      }
      setConflict(false);
      clearDetails();
    } else {
      writeDetails(fields);
    }
    saveSkills(draft);
    showToast(t.skills.saved);
    close();
    router.refresh();
  };

  const deleteData = async () => {
    if (!account) return;
    setSaving(true);
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await account.onDelete();
    } catch (error) {
      console.error("Could not delete the account", error);
      setDeleteFailed(true);
      return;
    } finally {
      setSaving(false);
      setDeleting(false);
    }
    clearDetails();
    forgetMarks();
    setSessionResume("");
    showToast(t.account.deleted);
    close();
    router.refresh();
  };

  const setField = (key: keyof LetterProfile, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
  };

  const onDragEnter = (event: DragEvent<HTMLDialogElement>) => {
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.currentTarget.style.setProperty("--drop-height", `${event.currentTarget.clientHeight}px`);
    setDragging(true);
  };

  const onDragOver = (event: DragEvent<HTMLDialogElement>) => {
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.currentTarget.style.setProperty("--drop-height", `${event.currentTarget.clientHeight}px`);
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDialogElement>) => {
    const next = event.relatedTarget;
    if (next === null || !(next instanceof Node) || !event.currentTarget.contains(next)) {
      setDragging(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLDialogElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file === undefined || reading) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setStatus(t.skills.pdfNotPdf);
      return;
    }
    void readPdf(file);
  };

  const dialog = (
    <dialog
      ref={dialogRef}
      className="skills-dialog"
      aria-labelledby={`${ids}-title`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      {...{ closedby: "any" }}
    >
      <div className={dragging ? "skills-drop is-active" : "skills-drop"} aria-hidden="true">
        <div className="skills-drop-frame">
          <FileUp size={48} strokeWidth={1.5} aria-hidden />
          <p>{t.skills.dropHere}</p>
        </div>
      </div>
      <div className="skills-dialog-head">
        <h2 className="skills-dialog-title" id={`${ids}-title`}>
          {t.skills.title}
        </h2>
        <Tooltip label={t.skills.close}>
          <button className="icon-btn" type="button" onClick={close} aria-label={t.skills.close}>
            <X size={18} strokeWidth={1.75} aria-hidden />
          </button>
        </Tooltip>
      </div>

      {draft.length > 0 ? (
        <ul className="chips chips-edit">
          {draft.map((name) => (
            <li className="chip chip-fit" key={name}>
              {name}
              <button
                className="chip-remove"
                type="button"
                onClick={() => updateDraft(draft.filter((skill) => skill !== name))}
                aria-label={t.skills.remove(name)}
              >
                <X size={14} strokeWidth={2} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="helper">{t.skills.empty}</p>
      )}

      <form className="skills-add" onSubmit={addOne}>
        <label className="flabel" htmlFor={`${ids}-skill`}>
          {t.skills.addSkill}
        </label>
        <div className="skills-row">
          <input
            className={skillShake ? "text-input shake" : "text-input"}
            id={`${ids}-skill`}
            list={`${ids}-catalog`}
            value={skillInput}
            onChange={(event) => {
              setSkillInput(event.target.value);
              setSkillInvalid(false);
              setSkillShake(false);
            }}
            onAnimationEnd={(event) => {
              if (event.target !== event.currentTarget) return;
              setSkillShake(false);
            }}
            aria-invalid={skillInvalid ? "true" : undefined}
            aria-describedby={skillInvalid ? statusId : undefined}
            placeholder={t.skills.placeholder}
            autoComplete="off"
          />
          <button className="btn-secondary" type="submit" disabled={skillInput.trim() === ""}>
            {t.skills.add}
          </button>
        </div>
        <datalist id={`${ids}-catalog`}>
          {SKILLS.map((skill) => (
            <option key={skill.name} value={skill.name} />
          ))}
        </datalist>
      </form>

      <output className="skills-status" id={statusId} ref={statusRef}>
        {status}
      </output>

      <div className="fgroup skills-resume">
        <label className="flabel" htmlFor={`${ids}-resume`}>
          {t.skills.pasteResume}
        </label>
        <textarea
          className="textarea"
          id={`${ids}-resume`}
          value={resume}
          onChange={(event) => {
            setResume(event.target.value);
            if (!account) setSessionResume(event.target.value);
          }}
          rows={5}
        />
        <div className="skills-row">
          <button
            className="btn-secondary"
            type="button"
            disabled={resume.trim() === ""}
            onClick={() => addFound(skillsFromResume(resume), t.skills.whereText)}
          >
            {t.skills.findSkills}
          </button>
          <label className="btn-secondary file-btn">
            <FileUp size={16} strokeWidth={1.75} aria-hidden />
            {t.skills.uploadPdf}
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
        <p className="helper">{t.skills.dropHint}</p>
        <p className="helper">{account ? t.account.resumeSaved : t.skills.privacy}</p>
      </div>

      <fieldset className="skills-details">
        <legend className="skills-section-title">{t.skills.forCoverLetters}</legend>
        <div className="skills-field">
          <label className="flabel" htmlFor={`${ids}-name`}>
            {t.skills.letterName}
          </label>
          <input
            className="text-input"
            id={`${ids}-name`}
            value={fields.name}
            maxLength={100}
            autoComplete="name"
            onChange={(event) => setField("name", event.target.value)}
          />
        </div>
        <div className="skills-field">
          <label className="flabel" htmlFor={`${ids}-about`}>
            {t.skills.letterAbout}
          </label>
          <textarea
            className="textarea"
            id={`${ids}-about`}
            value={fields.about}
            maxLength={ABOUT_MAX}
            rows={3}
            onChange={(event) => setField("about", event.target.value)}
          />
        </div>
        <div className="skills-field">
          <label className="flabel" htmlFor={`${ids}-github`}>
            {t.skills.letterGithub}
          </label>
          <input
            className="text-input"
            id={`${ids}-github`}
            value={fields.github}
            maxLength={200}
            onChange={(event) => setField("github", event.target.value)}
          />
        </div>
        <div className="skills-field">
          <label className="flabel" htmlFor={`${ids}-portfolio`}>
            {t.skills.letterPortfolio}
          </label>
          <input
            className="text-input"
            id={`${ids}-portfolio`}
            value={fields.portfolio}
            maxLength={200}
            onChange={(event) => setField("portfolio", event.target.value)}
          />
        </div>
        <p className="helper">{account ? t.skills.detailsAccount : t.skills.detailsVisitor}</p>
      </fieldset>

      {account &&
        (confirmDelete ? (
          <div className="skills-delete" ref={deleteRef}>
            <p className="helper">{t.account.deleteConfirm}</p>
            <div className="skills-row">
              <button className="btn-danger" type="button" disabled={saving} onClick={deleteData}>
                {deleting ? t.account.deleting : t.account.deleteYes}
              </button>
              <button
                className="btn-secondary"
                type="button"
                disabled={deleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteFailed(false);
                }}
              >
                {t.account.deleteNo}
              </button>
            </div>
            {deleteFailed && (
              <p className="skills-delete-error" role="alert">
                {t.account.deleteFailed}
              </p>
            )}
          </div>
        ) : (
          <button
            className="linkbtn linkbtn-danger"
            type="button"
            onClick={() => setConfirmDelete(true)}
          >
            {t.account.deleteData}
          </button>
        ))}

      <div className="skills-dialog-foot">
        <button className="btn-secondary" type="button" onClick={close}>
          {t.skills.cancel}
        </button>
        {conflict && (
          <button
            className="btn-secondary"
            type="button"
            disabled={saving}
            onClick={() => void save(true)}
          >
            {t.account.overwrite}
          </button>
        )}
        <button
          className="btn-primary"
          type="button"
          disabled={saving}
          onClick={() => void save(false)}
        >
          {t.skills.save}
          <span
            key={draft.length}
            className={countChanged ? "skills-count num-pop" : "skills-count"}
            aria-hidden="true"
          >
            {draft.length}
          </span>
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
        <p className="helper">{t.skills.cta}</p>
      )}
      <button className="linkbtn" type="button" onClick={open}>
        {skills.length > 0 ? t.skills.editSkills : t.skills.addSkills}
      </button>
      {mounted && createPortal(dialog, document.body)}
    </>
  );
}
