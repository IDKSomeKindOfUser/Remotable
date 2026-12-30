// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem, SendContacts } from "@/jobs/feed";
import { packSend } from "@/letters/pack";
import { sessionResume, setSessionResume } from "@/resume/session";
import type { FoundSkill } from "@/skills/extract";
import { pdfText } from "@/skills/pdf-text";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/skills/pdf-text", () => ({ pdfText: vi.fn() }));
vi.mock("@/resume/export-pdf", () => ({ resumePdf: vi.fn() }));
vi.mock("@/resume/export-docx", () => ({ resumeDocx: vi.fn() }));

afterEach(() => {
  cleanup();
  setSessionResume("");
  vi.mocked(pdfText).mockReset();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
  localStorage.clear();
  sessionStorage.clear();
});

const EMAIL = "qa+jobs@example.org";
const TELEGRAM = "@Acme_Hiring";
const DETAILS = { name: "Anna", about: "I test apps.", github: "", portfolio: "" };
const SHEET = `Ivan Sample
Frontend Developer

Experience
• Built a dashboard with React and TypeScript.

Skills
React, TypeScript`;

function item({
  skills = [],
  matched = [],
  send,
}: {
  skills?: FoundSkill[];
  matched?: string[];
  send?: SendContacts;
} = {}): FeedItem {
  const base: FeedItem = {
    job: {
      source: "himalayas",
      externalId: "1",
      title: "Frontend Developer",
      company: "Acme",
      url: "https://example.org/1",
      location: { kind: "worldwide" },
      seniority: [],
      salary: null,
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      expiresAt: new Date("2027-01-29T00:00:00Z"),
      skills,
    },
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched,
      missingRequired: [],
      missingOptional: [],
    },
  };
  if (send === undefined) return base;
  const [packed] = packSend([{ ...base, send }]);
  if (packed === undefined) throw new Error("Missing packed item");
  return packed;
}

function chooseFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  fireEvent.change(input);
}

function pdfFile(name = "cv.pdf") {
  return new File(["%PDF"], name, { type: "application/pdf" });
}

function accessibleDescription(element: Element): string {
  const ids = (element.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  return ids
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();
}

async function openLetter(lang: Lang) {
  const t = messages(lang).drawer;
  fireEvent.click(screen.getByRole("button", { name: t.coverLetter }));
  return screen.findByRole<HTMLTextAreaElement>("textbox", { name: t.letterText });
}

describe("letter email link description", () => {
  it("describes the email link with the mail warning and leaves Telegram without it", async () => {
    render(
      <VerdictDrawer
        item={item({ send: { email: EMAIL, telegram: TELEGRAM } })}
        country="KG"
        lang="en"
        details={DETAILS}
        onClose={vi.fn()}
        loadDescription={async () => `Contact: ${EMAIL} and ${TELEGRAM}`}
      />,
    );

    const letter = await openLetter("en");
    const box = letter.closest<HTMLElement>(".drawer-letter-box");
    if (box === null) throw new Error("Missing letter box");
    const inLetter = within(box);
    const emailLink = inLetter.getByRole("link", { name: `Write ${EMAIL}` });
    expect(accessibleDescription(emailLink)).toContain(messages("en").send.mailHint);

    const telegramLink = inLetter.getByRole("link", { name: TELEGRAM });
    expect(accessibleDescription(telegramLink)).not.toContain(messages("en").send.mailHint);
  });

  it.each([
    "en",
    "ru",
  ] as const)("%s letter email link keeps its description when the send block is not shown", async (lang) => {
    const t = messages(lang);
    render(
      <VerdictDrawer
        item={item()}
        country="KG"
        lang={lang}
        details={DETAILS}
        onClose={vi.fn()}
        loadDescription={async () => `Contact: ${EMAIL}`}
      />,
    );

    const letter = await openLetter(lang);
    expect(document.querySelector(".drawer-send")).toBeNull();
    const emailLink = within(
      letter.closest<HTMLElement>(".drawer-letter-box") ?? document.body,
    ).getByRole("link", { name: `${t.drawer.write} ${EMAIL}` });
    expect(accessibleDescription(emailLink)).toContain(t.send.mailHint);
  });
});

describe("guest PDF import in the skills editor", () => {
  it("shows the imported text in the textarea and keeps later edits in the session", async () => {
    const imported = "Built services with Python and PostgreSQL.";
    vi.mocked(pdfText).mockResolvedValue(imported);
    render(<SkillsEditor lang="en" skills={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add skills" }));
    const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error("No PDF input in the skills editor");
    const textarea = () => within(dialog).getByLabelText<HTMLTextAreaElement>("Paste your resume");

    chooseFile(input, pdfFile());
    await waitFor(() => expect(sessionResume()).toBe(imported));
    expect(textarea().value).toBe(imported);

    const edited = "Edited imported resume with Python.";
    fireEvent.change(textarea(), { target: { value: edited } });
    expect(textarea().value).toBe(edited);
    expect(sessionResume()).toBe(edited);
  });
});

describe("resume editor entry without extracted skills", () => {
  it("keeps the edit and download button for a job with no extracted skills", () => {
    const t = messages("en");
    render(<VerdictDrawer item={item()} country="KG" lang="en" resume={SHEET} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: t.editor.open }));
    const editor = screen
      .getAllByRole<HTMLDialogElement>("dialog", { name: "Resume for Acme", hidden: true })
      .find((dialog) => dialog.open);
    if (editor === undefined) throw new Error("The resume editor did not open");
    expect(
      within(editor).getByRole<HTMLTextAreaElement>("textbox", { name: t.editor.text }).value,
    ).toBe(SHEET);
  });

  it("keeps the edit and download button for a job with no extracted skills and a session resume", () => {
    setSessionResume(SHEET);
    render(<VerdictDrawer item={item()} country="KG" lang="en" onClose={vi.fn()} />);

    expect(screen.getByRole("button", { name: messages("en").editor.open })).toBeTruthy();
  });
});

describe("resume editor phone navigation focus", () => {
  it("moves focus to the preview and back to the textarea after the switch buttons", () => {
    const t = messages("en");
    render(
      <VerdictDrawer
        item={item({ skills: [{ name: "React", required: true }], matched: ["React"] })}
        country="KG"
        lang="en"
        resume={SHEET}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: t.editor.open }));
    const editor = screen
      .getAllByRole<HTMLDialogElement>("dialog", { name: "Resume for Acme", hidden: true })
      .find((dialog) => dialog.open);
    if (editor === undefined) throw new Error("The resume editor did not open");
    const inEditor = within(editor);
    const preview = inEditor.getByRole("region", { name: t.editor.preview });
    const textarea = inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: t.editor.text });

    fireEvent.click(inEditor.getByRole("button", { name: t.editor.toPreview }));
    const afterPreview = document.activeElement;
    expect(afterPreview === preview || preview.contains(afterPreview)).toBe(true);

    fireEvent.click(inEditor.getByRole("button", { name: t.editor.toText }));
    expect(document.activeElement).toBe(textarea);
  });
});
