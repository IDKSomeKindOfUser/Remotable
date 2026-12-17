// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { Toaster } from "@/app/_components/toast";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

function openButton() {
  return screen.getByRole("button", { name: /^(Edit|Add) skills$/ });
}

function openEditor(skills: string[]) {
  render(
    <>
      <SkillsEditor lang="en" skills={skills} />
      <Toaster />
    </>,
  );
  fireEvent.click(openButton());
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  const inDialog = within(dialog);
  const input = inDialog.getByLabelText<HTMLInputElement>("Add a skill");
  const count = () => {
    const element = dialog.querySelector(".skills-dialog-foot .btn-primary .skills-count");
    if (element === null) throw new Error("no .skills-count inside the save button");
    return element;
  };
  return { dialog, inDialog, input, count };
}

function add(input: HTMLInputElement, text: string) {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.closest("form") as HTMLFormElement);
}

describe("unknown skill", () => {
  it("shakes the field, marks it invalid and ties it to the message", () => {
    const { inDialog, input } = openEditor([]);

    add(input, "basket weaving");

    expect(input.classList.contains("shake")).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(inDialog.getByRole("status").id).toBe(describedBy);
  });

  it("can shake again after the first shake ends", () => {
    const { input } = openEditor([]);

    add(input, "basket weaving");
    fireEvent.animationEnd(input);
    expect(input.classList.contains("shake")).toBe(false);
    expect(input.getAttribute("aria-invalid")).toBe("true");

    add(input, "basket weaving");
    expect(input.classList.contains("shake")).toBe(true);
  });

  it("stops being invalid once the text changes", () => {
    const { input } = openEditor([]);

    add(input, "basket weaving");
    fireEvent.change(input, { target: { value: "reac" } });

    expect(input.classList.contains("shake")).toBe(false);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBeNull();
  });

  it("does not mark a known skill", () => {
    const { input } = openEditor([]);

    add(input, "react");

    expect(input.classList.contains("shake")).toBe(false);
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });
});

describe("skill count on the save button", () => {
  it("shows the number without changing the button name", () => {
    const { inDialog, count } = openEditor(["React", "Python"]);

    expect(count().textContent).toBe("2");
    expect(count().getAttribute("aria-hidden")).toBe("true");
    expect(count().classList.contains("num-pop")).toBe(false);
    expect(inDialog.getByRole("button", { name: "Save skills" })).toBeTruthy();
  });

  it("pops when the number changes, also back to the first value", () => {
    const { inDialog, input, count } = openEditor(["React", "Python"]);

    add(input, "typescript");
    expect(count().textContent).toBe("3");
    expect(count().classList.contains("num-pop")).toBe(true);

    const popped = count();
    fireEvent.click(inDialog.getByRole("button", { name: "Remove TypeScript" }));
    expect(count().textContent).toBe("2");
    expect(count().classList.contains("num-pop")).toBe(true);
    // A new node, so the CSS animation starts again.
    expect(count()).not.toBe(popped);
  });

  it("starts still when the dialog is opened again", () => {
    const { inDialog, input, count } = openEditor(["React"]);

    add(input, "python");
    fireEvent.click(inDialog.getByRole("button", { name: "Cancel" }));
    fireEvent.click(openButton());

    expect(count().textContent).toBe("1");
    expect(count().classList.contains("num-pop")).toBe(false);
  });
});

describe("saving", () => {
  it("draws a check in the toast without changing its text", async () => {
    const { inDialog } = openEditor(["React"]);

    await act(async () => {
      fireEvent.click(inDialog.getByRole("button", { name: "Save skills" }));
    });

    const toast = document.querySelector(".t-toast.is-open");
    expect(toast?.textContent).toBe("Skills saved");
    const check = toast?.querySelector("svg.toast-check");
    expect(check?.getAttribute("aria-hidden")).toBe("true");
    expect(check?.querySelector("path")?.getAttribute("pathLength")).toBe("1");
  });
});

describe("motion styles", () => {
  const css = readFileSync("src/app/globals.css", "utf8");

  it("animates the count and the toast check", () => {
    expect(css).toContain(".num-pop");
    expect(css).toContain(".toast-check");
  });
});
