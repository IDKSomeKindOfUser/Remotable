// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { parseUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  cleanup();
  refresh.mockClear();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

function savedSkills(): string[] {
  const pair = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${USER_SKILLS_COOKIE}=`));
  return parseUserSkills(pair?.slice(USER_SKILLS_COOKIE.length + 1));
}

function openEditor(skills: string[]) {
  const view = render(<SkillsEditor lang="en" skills={skills} />);
  fireEvent.click(screen.getByRole("button", { name: /^(Edit|Add) skills$/ }));
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  return { view, dialog, inDialog: within(dialog) };
}

function addSkill(inDialog: ReturnType<typeof within>, text: string) {
  fireEvent.change(inDialog.getByLabelText("Add a skill"), { target: { value: text } });
  fireEvent.click(inDialog.getByRole("button", { name: "Add" }));
}

describe("SkillsEditor", () => {
  it("adds a known skill and saves it to the cookie", () => {
    const { dialog, inDialog } = openEditor([]);

    addSkill(inDialog, "react");
    fireEvent.click(inDialog.getByRole("button", { name: "Save skills" }));

    expect(savedSkills()).toEqual(["React"]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
  });

  it("says when a skill is not in the list", () => {
    const { inDialog } = openEditor([]);

    addSkill(inDialog, "basket weaving");

    expect(inDialog.getByRole("status").textContent).toContain("is not in our skill list");
    expect(inDialog.queryByRole("list")).toBeNull();
  });

  it("finds skills in pasted resume text", () => {
    const { inDialog } = openEditor([]);

    fireEvent.change(inDialog.getByLabelText("Paste your resume"), {
      target: { value: "Built services with Python and PostgreSQL." },
    });
    fireEvent.click(inDialog.getByRole("button", { name: "Find skills" }));

    expect(inDialog.getByRole("button", { name: "Remove Python" })).toBeTruthy();
    expect(inDialog.getByRole("button", { name: "Remove PostgreSQL" })).toBeTruthy();
  });

  it("removes a skill", () => {
    const { inDialog } = openEditor(["React", "Python"]);

    fireEvent.click(inDialog.getByRole("button", { name: "Remove React" }));
    fireEvent.click(inDialog.getByRole("button", { name: "Save skills" }));

    expect(savedSkills()).toEqual(["Python"]);
  });

  it("cancel drops the changes", () => {
    const { dialog, inDialog } = openEditor(["React"]);

    fireEvent.click(inDialog.getByRole("button", { name: "Remove React" }));
    fireEvent.click(inDialog.getByRole("button", { name: "Cancel" }));

    expect(dialog.open).toBe(false);
    expect(document.cookie).not.toContain(USER_SKILLS_COOKIE);
    expect(refresh).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
    expect(within(dialog).getByRole("button", { name: "Remove React" })).toBeTruthy();
  });

  it("keeps the dialog outside the surrounding filter form", () => {
    const { container } = render(
      <form>
        <SkillsEditor lang="en" skills={[]} />
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add skills" }));

    const dialog = screen.getByRole("dialog");
    expect(container.contains(dialog)).toBe(false);
  });
});
