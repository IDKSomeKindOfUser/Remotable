// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import { messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import { sessionResume, setSessionResume } from "@/resume/session";
import type { FoundSkill } from "@/skills/extract";
import { pdfText } from "@/skills/pdf-text";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/skills/pdf-text", () => ({ pdfText: vi.fn() }));

afterEach(() => {
  cleanup();
  setSessionResume("");
  vi.mocked(pdfText).mockReset();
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

const HINT_TITLES = Object.values(HINTS).map((hint) => hint.title);
const PROMPT =
  "Compare your resume with what the job asks for. We show which skills are worth describing better.";
const COVERED = "Your resume covers every skill in this job.";
const PRIVACY = "Your resume stays in your browser.";

function item({
  externalId = "1",
  skills = JOB_SKILLS,
  matched = MATCHED,
}: {
  externalId?: string;
  skills?: FoundSkill[];
  matched?: string[];
} = {}): FeedItem {
  return {
    job: {
      source: "himalayas",
      externalId,
      url: `https://example.com/jobs/${externalId}`,
      title: "Frontend Developer",
      company: "Acme",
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

function drawer(item: FeedItem, resume?: string | null) {
  return (
    <VerdictDrawer
      item={item}
      country="KG"
      lang="en"
      onClose={() => {}}
      {...(resume === undefined ? {} : { resume })}
    />
  );
}

function renderDrawer({
  feedItem = item(),
  resume,
}: {
  feedItem?: FeedItem;
  resume?: string | null;
} = {}) {
  return render(drawer(feedItem, resume));
}

function resumeSection(): HTMLElement {
  const heading = screen.getByRole("heading", { level: 3, name: "Resume tips" });
  const section = heading.closest("section");
  if (section === null) throw new Error("The Resume tips heading is not inside a section");
  return section;
}

function hintGroup(hint: { title: string; explanation: string }): HTMLElement {
  const section = resumeSection();
  const heading = within(section).getByRole("heading", { level: 4, name: hint.title });
  const explanation = within(section).getByText(hint.explanation);
  const elements = Array.from(section.querySelectorAll<HTMLElement>("*"));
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

function chooseFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  fireEvent.change(input);
}

function fileInputIn(parent: ParentNode): HTMLInputElement {
  const input = parent.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error("No file input found");
  return input;
}

function pdfFile(name = "cv.pdf") {
  return new File(["%PDF"], name, { type: "application/pdf" });
}

function openSkillsEditor(account?: Parameters<typeof SkillsEditor>[0]["account"]) {
  render(<SkillsEditor lang="en" skills={["React"]} account={account} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  return { dialog, inDialog: within(dialog) };
}

describe("resume tips in the verdict drawer", () => {
  it("item 1: shows no resume tips when the job lists no skills", () => {
    renderDrawer({ feedItem: item({ skills: [], matched: [] }), resume: RESUME });

    expect(screen.queryByRole("heading", { level: 3, name: "Resume tips" })).toBeNull();
  });

  it("item 2: asks for a resume when there is none", () => {
    renderDrawer();

    const section = resumeSection();
    expect(within(section).getByText(PROMPT)).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Paste resume text" })).toBeTruthy();
    expect(within(section).getByText("Upload PDF")).toBeTruthy();
    expect(within(section).getByText(PRIVACY)).toBeTruthy();
    expect(within(section).queryByRole("textbox", { name: "Resume text" })).toBeNull();
  });

  it("item 3: compares pasted resume text and keeps it in the session", () => {
    renderDrawer();

    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Paste resume text" }));
    const textarea = within(resumeSection()).getByRole<HTMLTextAreaElement>("textbox", {
      name: "Resume text",
    });
    const compare = within(resumeSection()).getByRole<HTMLButtonElement>("button", {
      name: "Compare",
    });
    expect(textarea.value).toBe("");
    expect(compare.disabled).toBe(true);

    fireEvent.change(textarea, { target: { value: RESUME } });
    expect(compare.disabled).toBe(false);
    fireEvent.click(compare);

    expect(sessionResume()).toBe(RESUME);
    expectSkills(hintGroup(HINTS.once), [["Next.js", "required"]]);
  });

  it("item 4: lists skills under the four h4 hints with explanations and requirement labels", () => {
    renderDrawer({ resume: RESUME });

    const tips = screen.getByRole("heading", { level: 3, name: "Resume tips" });
    for (const name of ["You have", "Missing, required"]) {
      const group = screen.getByRole("heading", { level: 3, name });
      expect(group.compareDocumentPosition(tips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    const location = screen.getByRole("heading", { level: 3, name: "Location" });
    expect(tips.compareDocumentPosition(location) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expectSkills(hintGroup(HINTS.once), [["Next.js", "required"]]);
    expectSkills(hintGroup(HINTS.raise), [["TypeScript", "required"]]);
    expectSkills(hintGroup(HINTS.unmentioned), [
      ["Playwright", "required"],
      ["PostgreSQL", "nice to have"],
    ]);
    expectSkills(hintGroup(HINTS.absent), [["Docker", "required"]]);
  });

  it("item 4: renders only the hint lists that are not empty", () => {
    renderDrawer({
      feedItem: item({
        skills: [
          { name: "Next.js", required: true },
          { name: "TypeScript", required: true },
        ],
        matched: ["Next.js", "TypeScript"],
      }),
      resume: "Next.js at work.",
    });

    const section = resumeSection();
    expectSkills(hintGroup(HINTS.once), [["Next.js", "required"]]);
    expectSkills(hintGroup(HINTS.unmentioned), [["TypeScript", "required"]]);
    expect(
      within(section).queryByRole("heading", { level: 4, name: HINTS.raise.title }),
    ).toBeNull();
    expect(
      within(section).queryByRole("heading", { level: 4, name: HINTS.absent.title }),
    ).toBeNull();
    expect(within(section).queryByText(COVERED)).toBeNull();
  });

  it("item 5: says when the resume covers every skill in the job", () => {
    renderDrawer({
      feedItem: item({
        skills: [{ name: "Next.js", required: true }],
        matched: ["Next.js"],
      }),
      resume: "Next.js at work. Next.js at home.",
    });

    const section = resumeSection();
    expect(within(section).getByText(COVERED)).toBeTruthy();
    for (const title of HINT_TITLES) {
      expect(within(section).queryByRole("heading", { level: 4, name: title })).toBeNull();
    }
  });

  it("item 6: uses the signed-in resume prop without touching the session", () => {
    setSessionResume("visitor draft");
    renderDrawer({ resume: RESUME });

    const section = resumeSection();
    expectSkills(hintGroup(HINTS.once), [["Next.js", "required"]]);
    expectSkills(hintGroup(HINTS.raise), [["TypeScript", "required"]]);
    expect(within(section).queryByRole("button", { name: "Paste resume text" })).toBeNull();
    expect(within(section).queryByRole("button", { name: "Use another resume" })).toBeNull();
    expect(within(section).queryByText(PROMPT)).toBeNull();
    expect(sessionResume()).toBe("visitor draft");
  });

  it("item 7: shows session hints and forgets the session on Use another resume", () => {
    setSessionResume(RESUME);
    renderDrawer();

    expect(
      within(resumeSection()).getByRole("heading", { level: 4, name: HINTS.once.title }),
    ).toBeTruthy();
    expect(within(resumeSection()).queryByRole("button", { name: "Paste resume text" })).toBeNull();

    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Use another resume" }));

    expect(sessionResume()).toBe("");
    const section = resumeSection();
    expect(within(section).getByText(PROMPT)).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Paste resume text" })).toBeTruthy();
    expect(within(section).getByText("Upload PDF")).toBeTruthy();
    expect(within(section).getByText(PRIVACY)).toBeTruthy();
    expect(within(section).queryByRole("textbox", { name: "Resume text" })).toBeNull();
    expect(within(section).queryByRole("button", { name: "Use another resume" })).toBeNull();
    expect(within(section).queryByRole("heading", { level: 4, name: HINTS.once.title })).toBeNull();
  });

  it("item 8: keeps the session resume across unmounts and another job", () => {
    const first = render(drawer(item()));
    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Paste resume text" }));
    fireEvent.change(within(resumeSection()).getByRole("textbox", { name: "Resume text" }), {
      target: { value: RESUME },
    });
    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Compare" }));
    expect(sessionResume()).toBe(RESUME);
    first.unmount();

    renderDrawer({
      feedItem: item({
        externalId: "2",
        skills: [
          { name: "Next.js", required: true },
          { name: "TypeScript", required: true },
        ],
        matched: ["Next.js", "TypeScript"],
      }),
    });

    expect(
      within(resumeSection()).getByRole("heading", { level: 4, name: HINTS.once.title }),
    ).toBeTruthy();
    expectSkills(hintGroup(HINTS.raise), [["TypeScript", "required"]]);
    expect(within(resumeSection()).queryByRole("button", { name: "Paste resume text" })).toBeNull();
  });

  it("item 9: reads a PDF, shows hints and keeps its text in the session", async () => {
    vi.mocked(pdfText).mockResolvedValue(RESUME);
    renderDrawer();

    chooseFile(fileInputIn(resumeSection()), pdfFile());

    await screen.findByRole("heading", { level: 4, name: HINTS.once.title });
    await waitFor(() => expect(sessionResume()).toBe(RESUME));
    expect(vi.mocked(pdfText)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(pdfText)).toHaveBeenCalledWith(expect.any(Uint8Array));
    expectSkills(hintGroup(HINTS.raise), [["TypeScript", "required"]]);
  });

  it("item 9: says when a PDF has no text and leaves the session empty", async () => {
    vi.mocked(pdfText).mockResolvedValue("");
    renderDrawer();

    chooseFile(fileInputIn(resumeSection()), pdfFile("scan.pdf"));

    await screen.findByText(messages("en").skills.pdfNoText);
    expect(sessionResume()).toBe("");
    expect(
      within(resumeSection()).queryByRole("heading", { level: 4, name: HINTS.once.title }),
    ).toBeNull();
  });

  it("item 9: says when a PDF cannot be read and leaves the session empty", async () => {
    vi.mocked(pdfText).mockRejectedValue(new Error("broken"));
    renderDrawer();

    chooseFile(fileInputIn(resumeSection()), pdfFile("broken.pdf"));

    await screen.findByText(messages("en").skills.pdfError);
    expect(sessionResume()).toBe("");
  });
});

describe("focus when the hints appear", () => {
  function expectFocusOnTitle() {
    const title = screen.getByRole("heading", { level: 3, name: "Resume tips" });
    expect(document.activeElement).toBe(title);
  }

  it("moves focus to the block title after Compare", () => {
    renderDrawer();

    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Paste resume text" }));
    fireEvent.change(within(resumeSection()).getByRole("textbox", { name: "Resume text" }), {
      target: { value: RESUME },
    });
    fireEvent.click(within(resumeSection()).getByRole("button", { name: "Compare" }));

    expectFocusOnTitle();
  });

  it("moves focus to the block title after a PDF is read", async () => {
    vi.mocked(pdfText).mockResolvedValue(RESUME);
    renderDrawer();

    chooseFile(fileInputIn(resumeSection()), pdfFile());

    await screen.findByRole("heading", { level: 4, name: HINTS.once.title });
    await waitFor(expectFocusOnTitle);
  });
});

describe("resume session in the skills editor", () => {
  it("item 10: writes a visitor's typed resume to the session and opens with it", () => {
    setSessionResume("Saved in tab");
    const { dialog, inDialog } = openSkillsEditor();
    const textarea = () => inDialog.getByLabelText<HTMLTextAreaElement>("Paste your resume");

    expect(textarea().value).toBe("Saved in tab");

    fireEvent.change(textarea(), { target: { value: "Python and PostgreSQL" } });
    expect(sessionResume()).toBe("Python and PostgreSQL");

    fireEvent.click(inDialog.getByRole("button", { name: "Cancel" }));
    expect(dialog.open).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
    expect(textarea().value).toBe("Python and PostgreSQL");

    fireEvent.change(textarea(), { target: { value: "" } });
    expect(sessionResume()).toBe("");
  });

  it("item 10: writes a visitor's PDF text to the session", async () => {
    vi.mocked(pdfText).mockResolvedValue("Python and PostgreSQL");
    const { dialog } = openSkillsEditor();

    chooseFile(fileInputIn(dialog), pdfFile());

    await waitFor(() => expect(sessionResume()).toBe("Python and PostgreSQL"));
  });

  it("item 10: never writes the session for a signed-in user", async () => {
    setSessionResume("Visitor text");
    vi.mocked(pdfText).mockResolvedValue("Python and PostgreSQL");
    const { dialog, inDialog } = openSkillsEditor({
      resume: "Account resume",
      onSave: vi.fn(async () => true),
      onDelete: vi.fn(async () => {}),
    });
    const textarea = inDialog.getByLabelText<HTMLTextAreaElement>("Paste your resume");

    expect(textarea.value).toBe("Account resume");
    expect(sessionResume()).toBe("Visitor text");

    fireEvent.change(textarea, { target: { value: "Changed account resume" } });
    expect(sessionResume()).toBe("Visitor text");

    chooseFile(fileInputIn(dialog), pdfFile());
    await waitFor(() => expect(inDialog.getByRole("status").textContent).toContain("the PDF"));
    expect(sessionResume()).toBe("Visitor text");
  });
});
