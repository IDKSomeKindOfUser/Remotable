// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import { DETAILS_KEY, readDetails, writeDetails } from "@/letters/details";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/skills/pdf-text", () => ({ pdfText: vi.fn(async () => "Python and PostgreSQL") }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

const details = {
  name: "Alice Smith",
  about: "I build web apps.",
  github: "https://github.com/alice",
  portfolio: "https://alice.example.com",
};
const empty = { name: "", about: "", github: "", portfolio: "" };

function item(externalId = "1", company = "Acme"): FeedItem {
  return {
    job: {
      source: "himalayas",
      externalId,
      url: "https://example.com/jobs/1",
      title: "Frontend Developer",
      company,
      location: { kind: "worldwide" },
      seniority: [],
      salary: null,
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      skills: [],
    } as unknown as FeedItem["job"],
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched: ["React"],
      missingRequired: ["Docker"],
      missingOptional: [],
    },
  };
}

const noDescription = async () => null;
const letterText = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Letter text" });

async function writeLetter() {
  fireEvent.click(screen.getByRole("button", { name: "Cover letter" }));
  await waitFor(() => expect(letterText().value).toContain("Hello"));
  return letterText().value;
}

describe("letter details in the browser", () => {
  it("are kept between visits and survive broken or blocked storage", () => {
    expect(readDetails()).toEqual(empty);
    writeDetails(details);
    expect(readDetails()).toEqual(details);

    localStorage.setItem(DETAILS_KEY, "{broken");
    expect(readDetails()).toEqual(empty);
    localStorage.setItem(DETAILS_KEY, JSON.stringify({ name: 5, about: "ok" }));
    expect(readDetails()).toEqual({ ...empty, about: "ok" });

    const blocked = () => {
      throw new Error("blocked");
    };
    // A stub, not a spy: restoreAllMocks leaves spies on happy-dom's localStorage in place.
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(readDetails()).toEqual(empty);
    expect(() => writeDetails(details)).not.toThrow();
    vi.unstubAllGlobals();
  });
});

describe("cover letter in the drawer", () => {
  const drawer = (props: Partial<Parameters<typeof VerdictDrawer>[0]> = {}) => (
    <VerdictDrawer
      item={item()}
      country="KG"
      lang="en"
      onClose={() => {}}
      loadDescription={noDescription}
      {...props}
    />
  );

  it("is written from the job, the country and the details of this browser", async () => {
    writeDetails(details);
    const load = vi.fn(
      async () => "Please mention the word **PEACE** and tag RMTIz when applying.",
    );
    render(drawer({ loadDescription: load }));
    expect(screen.queryByRole("textbox", { name: "Letter text" })).toBeNull();

    const text = await writeLetter();

    expect(load).toHaveBeenCalledWith("himalayas", "1");
    expect(text).toContain("Hello Acme team,");
    expect(text).toContain("Frontend Developer");
    expect(text).toContain("React");
    expect(text).not.toContain("Docker");
    expect(text).toContain("Kyrgyzstan (UTC+6)");
    expect(text).toContain("I build web apps.");
    expect(text).toContain("Alice Smith");
    expect(text).toContain("P.S. PEACE #RMTIz");
  });

  it("uses the account's details, not the browser's, when signed in", async () => {
    writeDetails(details);
    render(drawer({ details: { ...empty, name: "Account Name" } }));

    const text = await writeLetter();

    expect(text).toContain("Account Name");
    expect(text).not.toContain("Alice Smith");
  });

  it("is still written when the posting cannot be loaded, and says so", async () => {
    render(
      drawer({
        loadDescription: async () => {
          throw new Error("down");
        },
      }),
    );

    const text = await writeLetter();

    expect(text).toContain("[Your name]");
    expect(screen.getByText(/Could not load the posting/)).toBeTruthy();
  });

  it("copies the text as the user edited it", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
    render(drawer());
    await writeLetter();

    fireEvent.change(letterText(), { target: { value: "My own words" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy letter" }));

    await waitFor(() => expect(screen.getByText("Copied")).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("My own words");
  });

  it("says when the browser refuses to copy", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(async () => {
      throw new Error("denied");
    });
    render(drawer());
    await writeLetter();

    fireEvent.click(screen.getByRole("button", { name: "Copy letter" }));

    await waitFor(() => expect(screen.getByText(/Could not copy/)).toBeTruthy());
  });

  it("does not carry one job's letter to another job", async () => {
    const view = render(drawer());
    await writeLetter();

    view.rerender(drawer({ item: item("2", "Globex") }));

    expect(screen.queryByRole("textbox", { name: "Letter text" })).toBeNull();
  });
});

function openEditor(account?: Parameters<typeof SkillsEditor>[0]["account"]) {
  render(<SkillsEditor lang="en" skills={["React"]} account={account} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  return { dialog, inDialog: within(dialog) };
}

const field = (inDialog: ReturnType<typeof within>, name: string) =>
  inDialog.getByLabelText(name) as HTMLInputElement;

const type = (inDialog: ReturnType<typeof within>, name: string, value: string) =>
  fireEvent.change(field(inDialog, name), { target: { value } });

const save = (inDialog: ReturnType<typeof within>) =>
  fireEvent.click(inDialog.getByRole("button", { name: "Save skills" }));

function account(saved?: typeof details, onSave = vi.fn(async () => true)) {
  return { resume: null, details: saved, onSave, onDelete: vi.fn(async () => {}) };
}

describe("letter details in the skills editor", () => {
  it("are saved in this browser for a visitor", async () => {
    const { dialog, inDialog } = openEditor();
    type(inDialog, "Name", "Alice Smith");
    type(inDialog, "About you", "I build web apps.");
    type(inDialog, "GitHub", "https://github.com/alice");
    type(inDialog, "Portfolio", "https://alice.example.com");
    expect(field(inDialog, "About you").maxLength).toBe(300);
    expect(readDetails()).toEqual(empty);

    save(inDialog);

    await waitFor(() => expect(dialog.open).toBe(false));
    expect(readDetails()).toEqual(details);
    fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
    expect(field(inDialog, "Name").value).toBe("Alice Smith");
  });

  it("go to the account when signed in and leave nothing in the browser", async () => {
    writeDetails(details);
    const signedIn = account();
    const { inDialog } = openEditor(signedIn);
    // A new account takes what the visitor typed before signing in.
    expect(field(inDialog, "Name").value).toBe("Alice Smith");

    save(inDialog);

    await waitFor(() => expect(localStorage.getItem(DETAILS_KEY)).toBeNull());
    expect(signedIn.onSave).toHaveBeenCalledWith({ skills: ["React"], resume: null, details });
  });

  it("stay in the browser when the account save fails", async () => {
    writeDetails(details);
    const signedIn = account(
      undefined,
      vi.fn(async () => false),
    );
    const { inDialog } = openEditor(signedIn);

    save(inDialog);

    await waitFor(() =>
      expect(inDialog.getByRole("status").textContent).toContain("Could not save"),
    );
    expect(readDetails()).toEqual(details);
  });

  it("can be cleared in the account", async () => {
    const signedIn = account(details);
    const { inDialog } = openEditor(signedIn);
    for (const name of ["Name", "About you", "GitHub", "Portfolio"]) type(inDialog, name, "");

    save(inDialog);

    await waitFor(() => expect(signedIn.onSave).toHaveBeenCalled());
    expect(signedIn.onSave).toHaveBeenCalledWith({
      skills: ["React"],
      resume: null,
      details: empty,
    });
  });

  it("are removed from the browser with the account", async () => {
    writeDetails(details);
    const signedIn = account(details);
    const { inDialog } = openEditor(signedIn);

    fireEvent.click(inDialog.getByRole("button", { name: "Delete my data" }));
    fireEvent.click(inDialog.getByRole("button", { name: "Delete everything" }));

    await waitFor(() => expect(localStorage.getItem(DETAILS_KEY)).toBeNull());
  });
});

describe("dropping a resume on the skills editor", () => {
  const drop = (dialog: HTMLElement, file: File) =>
    fireEvent.drop(dialog, { dataTransfer: { files: [file], types: ["Files"] } });

  it("reads a PDF and keeps the browser from opening it", async () => {
    const { dialog, inDialog } = openEditor();
    const file = new File(["%PDF"], "cv.pdf", { type: "application/pdf" });

    const over = fireEvent.dragOver(dialog, { dataTransfer: { files: [], types: ["Files"] } });
    const dropped = drop(dialog, file);

    expect(over).toBe(false);
    expect(dropped).toBe(false);
    await waitFor(() => expect(inDialog.getByText("PostgreSQL", { selector: "li" })).toBeTruthy());
  });

  it("refuses a file that is not a PDF", () => {
    const { dialog, inDialog } = openEditor();

    drop(dialog, new File(["x"], "cv.docx", { type: "application/msword" }));

    expect(inDialog.getByRole("status").textContent).toContain("Only PDF");
  });
});
