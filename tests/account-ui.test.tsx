// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountControls } from "@/app/_components/account-controls";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  cleanup();
  refresh.mockClear();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

function openSignedIn(resume: string | null, onSave = vi.fn(async () => true)) {
  const onDelete = vi.fn(async () => {});
  render(<SkillsEditor lang="en" skills={["React"]} account={{ resume, onSave, onDelete }} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  return { dialog, inDialog: within(dialog), onSave, onDelete };
}

describe("SkillsEditor for a signed-in user", () => {
  it("shows the saved resume and says it is kept encrypted", () => {
    const { inDialog } = openSignedIn("Senior React developer");

    expect(inDialog.getByLabelText<HTMLTextAreaElement>("Paste your resume").value).toBe(
      "Senior React developer",
    );
    expect(inDialog.getByText(/saved to your account, encrypted/)).toBeTruthy();
    expect(inDialog.queryByText(/stays in this browser/)).toBeNull();
  });

  it("saves skills and resume to the account", async () => {
    const { dialog, inDialog, onSave } = openSignedIn(null);

    fireEvent.change(inDialog.getByLabelText("Paste your resume"), {
      target: { value: "Python and PostgreSQL" },
    });
    fireEvent.click(inDialog.getByRole("button", { name: "Find skills" }));
    fireEvent.click(inDialog.getByRole("button", { name: "Save skills" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      skills: ["React", "Python", "PostgreSQL"],
      resume: "Python and PostgreSQL",
    });
    expect(dialog.open).toBe(false);
  });

  it("stays open and says so when saving fails", async () => {
    const { dialog, inDialog } = openSignedIn(
      null,
      vi.fn(async () => false),
    );

    fireEvent.click(inDialog.getByRole("button", { name: "Save skills" }));

    await waitFor(() =>
      expect(inDialog.getByRole("status").textContent).toContain("Could not save"),
    );
    expect(dialog.open).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("deletes the data only after a second confirmation", async () => {
    const { inDialog, onDelete } = openSignedIn("CV");

    fireEvent.click(inDialog.getByRole("button", { name: "Delete my data" }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(inDialog.getByText(/deletes your account, skills and saved resume/)).toBeTruthy();

    fireEvent.click(inDialog.getByRole("button", { name: "Delete everything" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
  });

  it("offers no deletion to a visitor who is not signed in", () => {
    render(<SkillsEditor lang="en" skills={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add skills" }));
    const dialog = within(screen.getByRole("dialog", { name: "Your skills" }));

    expect(dialog.queryByRole("button", { name: "Delete my data" })).toBeNull();
    expect(dialog.getByText(/stays in this browser/)).toBeTruthy();
  });
});

describe("AccountControls", () => {
  const signOut = vi.fn(async () => {});

  it("links to GitHub sign-in when nobody is signed in", () => {
    render(<AccountControls lang="en" enabled login={null} signOut={signOut} />);
    const link = screen.getByRole("link", { name: /Sign in/ });
    expect(link.getAttribute("href")).toBe("/auth/github");
  });

  it("shows the login and a sign-out button when signed in", () => {
    render(<AccountControls lang="en" enabled login="octo" signOut={signOut} />);
    expect(screen.getByText("octo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Sign in/ })).toBeNull();
  });

  it("shows nothing while sign-in is not set up", () => {
    const { container } = render(
      <AccountControls lang="en" enabled={false} login={null} signOut={signOut} />,
    );
    expect(container.textContent).toBe("");
  });
});
