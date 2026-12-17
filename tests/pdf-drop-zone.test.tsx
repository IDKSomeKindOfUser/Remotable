// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { cleanup, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const FILES = { dataTransfer: { types: ["Files"], files: [] } };

function openEditor() {
  render(<SkillsEditor lang="en" skills={[]} />);
  fireEvent.click(screen.getByRole("button", { name: /^(Edit|Add) skills$/ }));
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  const zone = () => {
    const element = dialog.querySelector(".skills-drop");
    if (element === null) throw new Error("no .skills-drop in the dialog");
    return element;
  };
  return { dialog, zone, active: () => zone().classList.contains("is-active") };
}

function leave(from: Element, to: Element | null) {
  const event = createEvent.dragLeave(from, FILES);
  Object.defineProperty(event, "relatedTarget", { value: to });
  fireEvent(from, event);
}

describe("PDF drop zone", () => {
  it("appears while a file is dragged over the dialog", () => {
    const { dialog, zone, active } = openEditor();
    expect(active()).toBe(false);

    fireEvent.dragEnter(dialog, FILES);

    expect(active()).toBe(true);
    expect(within(zone() as HTMLElement).getByText("Drop your PDF here")).toBeTruthy();
  });

  it("ignores dragged text", () => {
    const { dialog, active } = openEditor();

    fireEvent.dragEnter(dialog, { dataTransfer: { types: ["text/plain"], files: [] } });

    expect(active()).toBe(false);
  });

  it("stays while the pointer moves inside and hides when it leaves", () => {
    const { dialog, active } = openEditor();
    fireEvent.dragEnter(dialog, FILES);

    leave(dialog, within(dialog).getByLabelText("Add a skill"));
    expect(active()).toBe(true);

    leave(dialog, null);
    expect(active()).toBe(false);
  });

  it("hides after the drop", () => {
    const { dialog, active } = openEditor();
    fireEvent.dragEnter(dialog, FILES);

    fireEvent.drop(dialog, FILES);

    expect(active()).toBe(false);
  });
});

describe("drop zone styles", () => {
  it("is not caught by the dialog's fade rule for deleting data", () => {
    const css = readFileSync("src/app/globals.css", "utf8");

    expect(css).not.toMatch(/\.skills-dialog > :not\(\.skills-delete\)\s*\{\s*transition/);
  });
});
