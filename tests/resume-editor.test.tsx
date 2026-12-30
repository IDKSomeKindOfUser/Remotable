// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import { resumeBlocks, resumeFileName } from "@/resume/document";
import { resumeDocx } from "@/resume/export-docx";
import { resumePdf } from "@/resume/export-pdf";
import { sessionResume, setSessionResume } from "@/resume/session";
import type { FoundSkill } from "@/skills/extract";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/resume/export-pdf", () => ({ resumePdf: vi.fn() }));
vi.mock("@/resume/export-docx", () => ({ resumeDocx: vi.fn() }));

beforeEach(() => {
  vi.mocked(resumePdf).mockResolvedValue(new Blob(["pdf"], { type: "application/pdf" }));
  vi.mocked(resumeDocx).mockResolvedValue(new Blob(["docx"]));
});

afterEach(() => {
  cleanup();
  setSessionResume("");
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(resumePdf).mockReset();
  vi.mocked(resumeDocx).mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

const JOB_SKILLS: FoundSkill[] = [
  { name: "Next.js", required: true },
  { name: "TypeScript", required: true },
  { name: "Playwright", required: true },
  { name: "Docker", required: true },
  { name: "PostgreSQL", required: false },
];

const MATCHED = ["Next.js", "TypeScript", "Playwright", "PostgreSQL"];

const RESUME = `Built a dashboard with Next.js. ${"Worked well with the team. ".repeat(40)}Used TypeScript daily. Shipped TypeScript services.`;

const SHEET = `Ivan Sample
Frontend Developer

Experience
• Built a dashboard with React and TypeScript.
• Added tests with Playwright and Vitest.
• Kept the bundle small.
Short paragraph about the project.

Skills
React, TypeScript, Next.js`;

const EDITED = "Ivan Sample\nEdited resume text.";
const EDITED_RESUME = `${RESUME} Edited.`;
const OTHER_RESUME = "Another Person\nAnother resume.";

const HINTS = {
  once: {
    title: "Named once",
    explanation: "Name a project and say what you did there.",
  },
  raise: {
    title: "Move higher",
    explanation: "First named near the end. Move it closer to the top of your resume.",
  },
  unmentioned: {
    title: "You have it, your resume does not",
    explanation: "Add an example of your work for each of these.",
  },
  absent: {
    title: "Not in your resume or profile",
    explanation: "Add only what you have really worked with.",
  },
} as const;

const COVERED = "Your resume covers every skill in this job.";

const EN = {
  open: "Edit and download",
  back: "Back to the job",
  heading: (company: string) => `Resume for ${company}`,
  ownHeading: "Your resume",
  text: "Resume text",
  restore: "Restore the original text",
  preview: "Preview",
  toPreview: "Show preview",
  toText: "Back to text",
  pdf: "Download PDF",
  docx: "Download DOCX",
  preparing: "Preparing the file…",
  failed: "Could not prepare the file. Check your connection and try again.",
  note: "The text stays in this browser and is not saved to your account.",
  hintsTitle: "Resume tips",
} as const;

const RU = {
  open: "Поправить и скачать",
  back: "К вакансии",
  heading: (company: string) => `Резюме для ${company}`,
  ownHeading: "Ваше резюме",
  text: "Текст резюме",
  restore: "Вернуть исходный текст",
  preview: "Просмотр",
  toPreview: "К просмотру",
  toText: "К тексту",
  pdf: "Скачать PDF",
  docx: "Скачать DOCX",
  preparing: "Готовим файл…",
  failed: "Не получилось подготовить файл. Проверьте интернет и попробуйте ещё раз.",
  note: "Текст остаётся в этом браузере и не сохраняется в аккаунте.",
  hintsTitle: "Подсказки к резюме",
} as const;

const STRINGS = { en: EN, ru: RU } as const;

function item({
  externalId = "1",
  company = "Acme",
  title = "Frontend Developer",
  skills = JOB_SKILLS,
  matched = MATCHED,
}: {
  externalId?: string;
  company?: string;
  title?: string;
  skills?: FoundSkill[];
  matched?: string[];
} = {}): FeedItem {
  return {
    job: {
      source: "himalayas",
      externalId,
      url: `https://example.com/jobs/${externalId}`,
      title,
      company,
      location: { kind: "worldwide" },
      seniority: [],
      salary: null,
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      skills,
    } as unknown as FeedItem["job"],
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched,
      missingRequired: ["Docker"],
      missingOptional: [],
    },
  };
}

function renderDrawer({
  feedItem = item(),
  resume,
  lang = "en",
  onClose = () => {},
}: {
  feedItem?: FeedItem;
  resume?: string | null;
  lang?: "en" | "ru";
  onClose?: () => void;
} = {}) {
  return render(
    <VerdictDrawer
      item={feedItem}
      country="KG"
      lang={lang}
      onClose={onClose}
      {...(resume === undefined ? {} : { resume })}
    />,
  );
}

function openDialog(name: string): HTMLDialogElement {
  const dialogs = screen.getAllByRole<HTMLDialogElement>("dialog", { name, hidden: true });
  const open = dialogs.find((dialog) => dialog.open);
  if (open === undefined) throw new Error(`No open dialog named "${name}"`);
  return open;
}

function resumeSection(lang: "en" | "ru" = "en"): HTMLElement {
  const heading = screen.getByRole("heading", { level: 3, name: STRINGS[lang].hintsTitle });
  const section = heading.closest("section");
  if (section === null) throw new Error("The Resume tips heading is not inside a section");
  return section;
}

function openEditor({
  feedItem = item(),
  resume,
  lang = "en",
  onClose = () => {},
}: {
  feedItem?: FeedItem;
  resume?: string | null;
  lang?: "en" | "ru";
  onClose?: () => void;
} = {}) {
  const labels = STRINGS[lang];
  const view = renderDrawer({ feedItem, resume, lang, onClose });
  const drawer = openDialog(feedItem.job.title);
  fireEvent.click(within(resumeSection(lang)).getByRole("button", { name: labels.open }));
  const dialogName =
    feedItem.job.company.trim() === "" ? labels.ownHeading : labels.heading(feedItem.job.company);
  const editor = openDialog(dialogName);
  return { view, drawer, editor, inEditor: within(editor), labels };
}

function isClosed(dialog: HTMLDialogElement): boolean {
  return !dialog.isConnected || !dialog.open;
}

function openHints(editor: HTMLElement): HTMLDetailsElement {
  const details = editor.querySelector("details");
  if (details === null) throw new Error("The editor has no <details> hints strip");
  const summary = details.querySelector("summary");
  if (summary === null) throw new Error("The hints strip has no <summary>");
  if (!details.open) fireEvent.click(summary);
  return details;
}

function hintGroup(
  container: HTMLElement,
  hint: { title: string; explanation: string },
): HTMLElement {
  const heading = within(container).getByRole("heading", { level: 4, name: hint.title });
  const explanation = within(container).getByText(hint.explanation);
  const elements = Array.from(container.querySelectorAll<HTMLElement>("*"));
  const headingIndex = elements.indexOf(heading);
  const explanationIndex = elements.indexOf(explanation);
  expect(headingIndex).toBeGreaterThanOrEqual(0);
  expect(explanationIndex).toBeGreaterThan(headingIndex);

  const nextHeadingIndex = elements.findIndex(
    (element, index) => index > explanationIndex && element.tagName === "H4",
  );
  const end = nextHeadingIndex === -1 ? elements.length : nextHeadingIndex;
  const list = elements
    .slice(explanationIndex + 1, end)
    .find((element) => element.tagName === "UL" || element.tagName === "OL");
  if (list === undefined) throw new Error(`No list after "${hint.title}"`);
  return list;
}

function expectSkills(list: HTMLElement, expected: [string, string][]) {
  const entries = within(list).getAllByRole("listitem");
  expect(entries).toHaveLength(expected.length);
  expected.forEach(([name, label], index) => {
    const text = entries[index]?.textContent ?? "";
    expect(text).toContain(name);
    expect(text).toContain(label);
  });
}

function captureDownloads() {
  const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:resume-file");
  const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const clicks: { download: string; href: string }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ download: this.download, href: this.getAttribute("href") ?? "" });
  });
  return { createObjectURL, revokeObjectURL, clicks, click };
}

describe("resume editor entry in the drawer", () => {
  it("shows no edit button without a resume", () => {
    renderDrawer();

    expect(within(resumeSection()).queryByRole("button", { name: EN.open })).toBeNull();
  });

  it("opens from the account resume", () => {
    renderDrawer({ resume: RESUME });

    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));

    const editor = openDialog("Resume for Acme");
    expect(editor.open).toBe(true);
    expect(within(editor).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      RESUME,
    );
  });

  it("opens from the session resume", () => {
    setSessionResume(RESUME);
    renderDrawer();

    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));

    const editor = openDialog("Resume for Acme");
    expect(editor.open).toBe(true);
    expect(within(editor).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      RESUME,
    );
  });
});

describe("resume editor dialog", () => {
  it("portals a native dialog labelled by the company heading with the job title under it", () => {
    const onClose = vi.fn();
    const { editor, drawer, inEditor } = openEditor({ resume: RESUME, onClose });

    expect(editor.tagName).toBe("DIALOG");
    expect(editor.open).toBe(true);
    expect(editor.parentElement).toBe(document.body);
    expect(drawer.contains(editor)).toBe(false);

    const heading = inEditor.getByRole("heading", { level: 2, name: "Resume for Acme" });
    expect(editor.getAttribute("aria-labelledby")).toBe(heading.id);
    const jobTitle = inEditor.getByText("Frontend Developer");
    expect(
      heading.compareDocumentPosition(jobTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("uses Your resume when the company is empty", () => {
    const { inEditor } = openEditor({
      feedItem: item({ company: "" }),
      resume: RESUME,
    });

    expect(inEditor.getByRole("heading", { level: 2, name: EN.ownHeading })).toBeTruthy();
    expect(inEditor.getByText("Frontend Developer")).toBeTruthy();
  });

  it("shows the header buttons, textarea, restore button and note", () => {
    const { inEditor } = openEditor({ resume: RESUME });

    for (const name of [EN.back, EN.pdf, EN.docx, EN.restore]) {
      expect(inEditor.getByRole("button", { name })).toBeTruthy();
    }
    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      RESUME,
    );
    expect(inEditor.getByText(EN.note)).toBeTruthy();
  });

  it("renders the preview sheet from resume blocks", () => {
    const { inEditor } = openEditor({ resume: SHEET });

    const preview = inEditor.getByRole("region", { name: EN.preview });
    expect(within(preview).getByRole("heading", { level: 3, name: EN.preview })).toBeTruthy();
    expect(within(preview).getByRole("heading", { level: 4, name: "Ivan Sample" })).toBeTruthy();
    expect(within(preview).getByRole("heading", { level: 5, name: "Experience" })).toBeTruthy();
    expect(within(preview).getByRole("heading", { level: 5, name: "Skills" })).toBeTruthy();

    const lists = within(preview).getAllByRole("list");
    expect(lists).toHaveLength(1);
    const bullets = within(lists[0] as HTMLElement).getAllByRole("listitem");
    expect(bullets.map((entry) => entry.textContent)).toEqual([
      "Built a dashboard with React and TypeScript.",
      "Added tests with Playwright and Vitest.",
      "Kept the bundle small.",
    ]);
    expect(within(preview).getByText("Frontend Developer").tagName).toBe("P");
    expect(within(preview).getByText("Short paragraph about the project.").tagName).toBe("P");
    expect(within(preview).getByText("React, TypeScript, Next.js").tagName).toBe("P");
  });

  it("lists the same four hint groups as the drawer block", () => {
    renderDrawer({ resume: RESUME });
    expectSkills(hintGroup(resumeSection(), HINTS.once), [["Next.js", "required"]]);
    expectSkills(hintGroup(resumeSection(), HINTS.raise), [["TypeScript", "required"]]);
    expectSkills(hintGroup(resumeSection(), HINTS.unmentioned), [
      ["Playwright", "required"],
      ["PostgreSQL", "nice to have"],
    ]);
    expectSkills(hintGroup(resumeSection(), HINTS.absent), [["Docker", "required"]]);

    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));
    const editor = openDialog("Resume for Acme");
    const details = openHints(editor);
    expect(details.querySelector("summary")?.textContent).toContain(EN.hintsTitle);
    expectSkills(hintGroup(details, HINTS.once), [["Next.js", "required"]]);
    expectSkills(hintGroup(details, HINTS.raise), [["TypeScript", "required"]]);
    expectSkills(hintGroup(details, HINTS.unmentioned), [
      ["Playwright", "required"],
      ["PostgreSQL", "nice to have"],
    ]);
    expectSkills(hintGroup(details, HINTS.absent), [["Docker", "required"]]);
  });

  it("says when the resume covers every skill", () => {
    const single = item({
      skills: [{ name: "Next.js", required: true }],
      matched: ["Next.js"],
    });
    const { editor } = openEditor({
      feedItem: single,
      resume: "Ivan Sample\nNext.js at work. Next.js at home.",
    });

    const details = openHints(editor);
    expect(within(details).getByText(COVERED)).toBeTruthy();
    for (const hint of Object.values(HINTS)) {
      expect(within(details).queryByRole("heading", { level: 4, name: hint.title })).toBeNull();
    }
  });

  it("updates the preview and hints while typing", () => {
    const single = item({
      skills: [{ name: "Next.js", required: true }],
      matched: ["Next.js"],
    });
    const original = "Ivan Sample\nBuilt a dashboard with Next.js.";
    const { editor, inEditor } = openEditor({ feedItem: single, resume: original });
    const details = openHints(editor);
    expectSkills(hintGroup(details, HINTS.once), [["Next.js", "required"]]);
    const preview = inEditor.getByRole("region", { name: EN.preview });
    expect(within(preview).queryByRole("heading", { level: 5, name: "Experience" })).toBeNull();

    const updated = `${original}\nExperience\n• Shipped Next.js features.\n• Mentored two developers.`;
    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: updated },
    });

    expect(within(preview).getByRole("heading", { level: 5, name: "Experience" })).toBeTruthy();
    const items = within(within(preview).getByRole("list")).getAllByRole("listitem");
    expect(items.map((entry) => entry.textContent)).toEqual([
      "Shipped Next.js features.",
      "Mentored two developers.",
    ]);
    expect(within(details).getByText(COVERED)).toBeTruthy();
    expect(within(details).queryByRole("heading", { level: 4, name: HINTS.once.title })).toBeNull();
  });

  it("restores the original text and preview", () => {
    const { inEditor } = openEditor({ resume: SHEET });
    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: "Changed text" },
    });
    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      "Changed text",
    );
    const editedPreview = inEditor.getByRole("region", { name: EN.preview });
    expect(
      within(editedPreview).queryByRole("heading", { level: 4, name: "Ivan Sample" }),
    ).toBeNull();

    fireEvent.click(inEditor.getByRole("button", { name: EN.restore }));

    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(SHEET);
    const restoredPreview = inEditor.getByRole("region", { name: EN.preview });
    expect(
      within(restoredPreview).getByRole("heading", { level: 4, name: "Ivan Sample" }),
    ).toBeTruthy();
    expect(
      within(restoredPreview).getByRole("heading", { level: 5, name: "Experience" }),
    ).toBeTruthy();

    fireEvent.click(inEditor.getByRole("button", { name: EN.back }));
    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));
    const reopened = openDialog("Resume for Acme");
    expect(
      within(reopened).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value,
    ).toBe(SHEET);
  });

  it("scrolls between the text and the preview with the phone buttons", () => {
    const scrolled: Element[] = [];
    vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (
      this: HTMLElement,
    ) {
      scrolled.push(this);
    });
    const { inEditor } = openEditor({ resume: SHEET });
    const preview = inEditor.getByRole("region", { name: EN.preview });
    const textarea = inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text });

    fireEvent.click(inEditor.getByRole("button", { name: EN.toPreview }));
    expect(scrolled.some((element) => element === preview || preview.contains(element))).toBe(true);

    scrolled.length = 0;
    fireEvent.click(inEditor.getByRole("button", { name: EN.toText }));
    expect(
      scrolled.some(
        (element) =>
          element === textarea || element.contains(textarea) || textarea.contains(element),
      ),
    ).toBe(true);
  });

  it("closes only the editor on Back", () => {
    const onClose = vi.fn();
    const { editor, drawer, inEditor } = openEditor({ resume: RESUME, onClose });

    fireEvent.click(inEditor.getByRole("button", { name: EN.back }));

    expect(isClosed(editor)).toBe(true);
    expect(drawer.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(within(resumeSection()).getByRole("button", { name: EN.open })).toBeTruthy();
  });

  it("closes only the editor on Escape", async () => {
    const onClose = vi.fn();
    const { editor, drawer } = openEditor({ resume: RESUME, onClose });
    const cancel = new Event("cancel", { cancelable: true });

    await act(async () => {
      editor.dispatchEvent(cancel);
    });

    expect(isClosed(editor)).toBe(true);
    expect(drawer.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("resume editor edits", () => {
  it("keeps session edits after closing and reopening from another job with the same resume", () => {
    setSessionResume(SHEET);
    const first = openEditor({ feedItem: item({ externalId: "1" }) });
    fireEvent.change(first.inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED },
    });
    fireEvent.click(first.inEditor.getByRole("button", { name: EN.back }));
    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));
    const reopened = openDialog("Resume for Acme");
    expect(
      within(reopened).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value,
    ).toBe(EDITED);
    first.view.unmount();

    const second = openEditor({
      feedItem: item({ externalId: "2", company: "Globex", title: "UI Engineer" }),
    });
    expect(second.inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      EDITED,
    );
    const preview = second.inEditor.getByRole("region", { name: EN.preview });
    expect(within(preview).getByText("Edited resume text.")).toBeTruthy();
  });

  it("keeps account edits per original resume", () => {
    const first = openEditor({ feedItem: item({ externalId: "1" }), resume: RESUME });
    fireEvent.change(first.inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED_RESUME },
    });
    fireEvent.click(first.inEditor.getByRole("button", { name: EN.back }));
    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));
    const reopened = openDialog("Resume for Acme");
    expect(
      within(reopened).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value,
    ).toBe(EDITED_RESUME);
    first.view.unmount();

    const second = openEditor({
      feedItem: item({ externalId: "2", company: "Globex", title: "UI Engineer" }),
      resume: RESUME,
    });
    expect(second.inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      EDITED_RESUME,
    );
    second.view.unmount();

    const third = openEditor({ feedItem: item({ externalId: "3" }), resume: OTHER_RESUME });
    expect(third.inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      OTHER_RESUME,
    );
  });

  it("drops the draft after Use another resume", () => {
    setSessionResume(SHEET);
    const { inEditor } = openEditor();
    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED },
    });
    fireEvent.click(inEditor.getByRole("button", { name: EN.back }));

    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Use another resume" }));
    expect(sessionResume()).toBe("");
    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Paste resume text" }));
    fireEvent.change(within(resumeSection()).getByRole("textbox", { name: EN.text }), {
      target: { value: SHEET },
    });
    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Compare" }));
    expect(sessionResume()).toBe(SHEET);

    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));
    const reopened = openDialog("Resume for Acme");
    expect(
      within(reopened).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value,
    ).toBe(SHEET);
  });

  it("drops a draft when the session resume is cleared while already empty", () => {
    const first = openEditor({ resume: RESUME });
    fireEvent.change(first.inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED_RESUME },
    });
    fireEvent.click(first.inEditor.getByRole("button", { name: EN.back }));

    act(() => setSessionResume(""));
    fireEvent.click(within(resumeSection()).getByRole("button", { name: EN.open }));
    const reopened = openDialog("Resume for Acme");
    expect(
      within(reopened).getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value,
    ).toBe(RESUME);
  });

  it("does not change the session resume while editing", () => {
    setSessionResume(SHEET);
    const { inEditor } = openEditor();

    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED },
    });

    expect(sessionResume()).toBe(SHEET);
  });

  it("does not change the account resume while editing", () => {
    setSessionResume("visitor draft");
    const { inEditor } = openEditor({ resume: RESUME });

    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED_RESUME },
    });

    expect(sessionResume()).toBe("visitor draft");
    fireEvent.click(inEditor.getByRole("button", { name: EN.restore }));
    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      RESUME,
    );
  });

  it("keeps edits out of browser storage and the network", () => {
    const { inEditor } = openEditor({ resume: RESUME });
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const cookie = document.cookie;

    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED_RESUME },
    });
    fireEvent.click(inEditor.getByRole("button", { name: EN.back }));

    expect(setItem).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe(cookie);
  });

  it("stores drafts per original in memory and drops them on setSessionResume('')", async () => {
    type SessionModule = typeof import("@/resume/session") & {
      resumeDraft(original: string): string;
      setResumeDraft(original: string, text: string): void;
    };
    const session = (await import("@/resume/session")) as SessionModule;

    expect(session.resumeDraft(RESUME)).toBe(RESUME);
    session.setResumeDraft(RESUME, EDITED_RESUME);
    expect(session.resumeDraft(RESUME)).toBe(EDITED_RESUME);
    expect(session.resumeDraft("Other original")).toBe("Other original");
    session.setSessionResume("");
    expect(session.resumeDraft(RESUME)).toBe(RESUME);

    session.setResumeDraft(RESUME, EDITED_RESUME);
    session.setSessionResume("");
    expect(session.resumeDraft(RESUME)).toBe(RESUME);
  });
});

describe("resume downloads", () => {
  it("prepares a PDF, disables both download buttons and clicks a temporary anchor", async () => {
    const { createObjectURL, clicks } = captureDownloads();
    let resolvePdf!: (blob: Blob) => void;
    vi.mocked(resumePdf).mockReturnValue(
      new Promise<Blob>((resolve) => {
        resolvePdf = resolve;
      }),
    );
    const { inEditor } = openEditor({ resume: SHEET });
    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED },
    });
    const pdfButton = inEditor.getByRole<HTMLButtonElement>("button", { name: EN.pdf });
    const docxButton = inEditor.getByRole<HTMLButtonElement>("button", { name: EN.docx });

    fireEvent.click(pdfButton);

    expect(pdfButton.disabled).toBe(true);
    expect(docxButton.disabled).toBe(true);
    expect(inEditor.getByRole("status").textContent).toContain(EN.preparing);
    const blocks = resumeBlocks(EDITED);
    expect(vi.mocked(resumePdf)).toHaveBeenCalledWith(blocks);

    const blob = new Blob(["pdf-bytes"], { type: "application/pdf" });
    await act(async () => {
      resolvePdf(blob);
    });

    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(vi.mocked(resumeDocx)).not.toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicks[0]).toEqual({
      download: resumeFileName(blocks, "pdf"),
      href: "blob:resume-file",
    });
    expect(clicks[0]?.download).toBe("Ivan Sample.pdf");
    expect(document.querySelectorAll("a[download]")).toHaveLength(0);
    expect(inEditor.getByRole<HTMLButtonElement>("button", { name: EN.pdf }).disabled).toBe(false);
    expect(inEditor.getByRole<HTMLButtonElement>("button", { name: EN.docx }).disabled).toBe(false);
    expect(inEditor.queryByText(EN.preparing)).toBeNull();
  });

  it("downloads DOCX with the edited blocks and a docx file name", async () => {
    const { createObjectURL, clicks } = captureDownloads();
    const blob = new Blob(["docx-bytes"]);
    vi.mocked(resumeDocx).mockResolvedValue(blob);
    const { inEditor } = openEditor({ resume: SHEET });
    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED },
    });

    fireEvent.click(inEditor.getByRole("button", { name: EN.docx }));

    await waitFor(() => expect(clicks).toHaveLength(1));
    const blocks = resumeBlocks(EDITED);
    expect(vi.mocked(resumeDocx)).toHaveBeenCalledWith(blocks);
    expect(vi.mocked(resumePdf)).not.toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicks[0]).toEqual({
      download: resumeFileName(blocks, "docx"),
      href: "blob:resume-file",
    });
    expect(clicks[0]?.download).toBe("Ivan Sample.docx");
  });

  it("revokes the object URL later, not synchronously", async () => {
    vi.useFakeTimers();
    const { revokeObjectURL, clicks } = captureDownloads();
    const { inEditor } = openEditor({ resume: SHEET });

    await act(async () => {
      fireEvent.click(inEditor.getByRole("button", { name: EN.pdf }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(clicks).toHaveLength(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:resume-file");
  });

  it("shows an alert on failure, keeps the text and clears it on a successful retry", async () => {
    const { clicks } = captureDownloads();
    vi.mocked(resumePdf).mockRejectedValueOnce(new Error("font not loaded"));
    const { inEditor } = openEditor({ resume: SHEET });
    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), {
      target: { value: EDITED },
    });

    fireEvent.click(inEditor.getByRole("button", { name: EN.pdf }));

    const alert = await inEditor.findByRole("alert");
    expect(alert.textContent).toBe(EN.failed);
    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: EN.text }).value).toBe(
      EDITED,
    );
    expect(inEditor.getByRole<HTMLButtonElement>("button", { name: EN.pdf }).disabled).toBe(false);
    expect(inEditor.getByRole<HTMLButtonElement>("button", { name: EN.docx }).disabled).toBe(false);
    expect(inEditor.queryByText(EN.preparing)).toBeNull();
    expect(clicks).toHaveLength(0);

    const blob = new Blob(["pdf-bytes"], { type: "application/pdf" });
    vi.mocked(resumePdf).mockResolvedValueOnce(blob);
    fireEvent.click(inEditor.getByRole("button", { name: EN.pdf }));

    await waitFor(() => expect(clicks).toHaveLength(1));
    await waitFor(() => expect(inEditor.queryByRole("alert")).toBeNull());
    await waitFor(() =>
      expect(inEditor.getByRole<HTMLButtonElement>("button", { name: EN.pdf }).disabled).toBe(
        false,
      ),
    );
  });

  it("disables both download buttons when the text is empty", () => {
    const { inEditor } = openEditor({ resume: SHEET });
    const pdfButton = () => inEditor.getByRole<HTMLButtonElement>("button", { name: EN.pdf });
    const docxButton = () => inEditor.getByRole<HTMLButtonElement>("button", { name: EN.docx });
    expect(pdfButton().disabled).toBe(false);
    expect(docxButton().disabled).toBe(false);

    fireEvent.change(inEditor.getByRole("textbox", { name: EN.text }), { target: { value: "" } });

    expect(pdfButton().disabled).toBe(true);
    expect(docxButton().disabled).toBe(true);
  });
});

describe("resume editor Russian strings", () => {
  it("uses Russian strings across the editor", async () => {
    let rejectPdf!: (error: Error) => void;
    vi.mocked(resumePdf).mockReturnValue(
      new Promise<Blob>((_resolve, reject) => {
        rejectPdf = reject;
      }),
    );
    const { editor, inEditor, view } = openEditor({ resume: SHEET, lang: "ru" });

    expect(inEditor.getByRole("heading", { level: 2, name: RU.heading("Acme") })).toBeTruthy();
    // Twice: the job title under the heading and the same line in the resume preview.
    expect(inEditor.getAllByText("Frontend Developer")).toHaveLength(2);
    for (const name of [RU.back, RU.restore, RU.toPreview, RU.toText, RU.pdf, RU.docx]) {
      expect(inEditor.getByRole("button", { name })).toBeTruthy();
    }
    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: RU.text }).value).toBe(SHEET);
    expect(inEditor.getByRole("region", { name: RU.preview })).toBeTruthy();
    expect(inEditor.getByRole("heading", { level: 3, name: RU.preview })).toBeTruthy();
    const details = openHints(editor);
    expect(details.querySelector("summary")?.textContent).toContain(RU.hintsTitle);
    expect(inEditor.getByText(RU.note)).toBeTruthy();

    fireEvent.click(inEditor.getByRole("button", { name: RU.pdf }));
    expect(inEditor.getByRole("status").textContent).toContain(RU.preparing);
    expect(inEditor.getByRole<HTMLButtonElement>("button", { name: RU.pdf }).disabled).toBe(true);
    expect(inEditor.getByRole<HTMLButtonElement>("button", { name: RU.docx }).disabled).toBe(true);
    await act(async () => {
      rejectPdf(new Error("offline"));
    });
    expect((await inEditor.findByRole("alert")).textContent).toBe(RU.failed);
    expect(inEditor.getByRole<HTMLTextAreaElement>("textbox", { name: RU.text }).value).toBe(SHEET);
    view.unmount();

    const other = openEditor({
      feedItem: item({ company: "" }),
      resume: SHEET,
      lang: "ru",
    });
    const ownHeading = other.inEditor.getByRole("heading", { level: 2, name: RU.ownHeading });
    expect(other.editor.getAttribute("aria-labelledby")).toBe(ownHeading.id);
  });
});
