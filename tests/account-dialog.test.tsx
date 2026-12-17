// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type SkillsAccount, SkillsEditor } from "@/app/_components/skills-editor";
import { Toaster } from "@/app/_components/toast";
import { readDetails, withGithub, writeDetails } from "@/letters/details";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const EMPTY = { name: "", about: "", github: "", portfolio: "" };

function openEditor(account: Partial<SkillsAccount>) {
  render(
    <>
      <SkillsEditor
        lang="en"
        skills={[]}
        account={{
          resume: null,
          onSave: async () => true,
          onDelete: async () => {},
          ...account,
        }}
      />
      <Toaster />
    </>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^(Edit|Add) skills$/ }));
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  return { dialog, inDialog: within(dialog) };
}

const github = (inDialog: ReturnType<typeof within>) =>
  (inDialog.getByLabelText("GitHub") as HTMLInputElement).value;

async function confirmDelete(inDialog: ReturnType<typeof within>) {
  fireEvent.click(inDialog.getByRole("button", { name: "Delete my data" }));
  await act(async () => {
    fireEvent.click(inDialog.getByRole("button", { name: "Delete everything" }));
  });
}

describe("GitHub profile of the signed-in user", () => {
  it("fills only an empty field", () => {
    expect(withGithub(EMPTY, "octocat").github).toBe("https://github.com/octocat");
    expect(withGithub({ ...EMPTY, github: "github.com/other" }, "octocat").github).toBe(
      "github.com/other",
    );
  });

  it("is already in the dialog field", () => {
    const { inDialog } = openEditor({ login: "octocat" });

    expect(github(inDialog)).toBe("https://github.com/octocat");
  });

  it("keeps the details typed before signing in", () => {
    writeDetails({ ...EMPTY, name: "Ann" });
    const { inDialog } = openEditor({ login: "octocat" });

    expect((inDialog.getByLabelText("Name") as HTMLInputElement).value).toBe("Ann");
    expect(github(inDialog)).toBe("https://github.com/octocat");
  });
});

describe("deleting the account data", () => {
  it("shows the progress and blocks both buttons", async () => {
    const { inDialog } = openEditor({ onDelete: () => new Promise<void>(() => {}) });

    await confirmDelete(inDialog);

    const busy = inDialog.getByRole<HTMLButtonElement>("button", { name: "Deleting…" });
    expect(busy.disabled).toBe(true);
    const keep = inDialog.getByRole<HTMLButtonElement>("button", { name: "Keep my data" });
    expect(keep.disabled).toBe(true);
  });

  it("closes the dialog and confirms with a toast", async () => {
    const { dialog } = openEditor({});

    await confirmDelete(within(dialog));

    expect(dialog.open).toBe(false);
    expect(screen.getByText("Your data is deleted")).toBeTruthy();
  });

  it("stays open, says so and keeps the browser details when it fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeDetails({ ...EMPTY, name: "Ann" });
    const { dialog, inDialog } = openEditor({
      onDelete: () => Promise.reject(new Error("database down")),
    });

    await confirmDelete(inDialog);

    expect(dialog.open).toBe(true);
    expect(inDialog.getByRole("alert").textContent).toContain("Could not delete");
    expect(readDetails().name).toBe("Ann");
    const retry = inDialog.getByRole<HTMLButtonElement>("button", { name: "Delete everything" });
    expect(retry.disabled).toBe(false);
  });
});
