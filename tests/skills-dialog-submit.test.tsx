// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

// On the page the editor sits inside the feed form, and React events bubble through its portal.
function openInsideForm() {
  const outerSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  render(
    <form onSubmit={outerSubmit}>
      <SkillsEditor lang="en" skills={[]} />
    </form>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add skills" }));
  const dialog = screen.getByRole("dialog", { name: "Your skills" });
  const inDialog = within(dialog);
  const input = inDialog.getByLabelText<HTMLInputElement>("Add a skill");
  const add = (text: string) => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
  };
  return { inDialog, add, outerSubmit };
}

it("does not submit the feed form when a skill is added", () => {
  const { add, outerSubmit } = openInsideForm();

  add("react");
  add("basket weaving");

  expect(outerSubmit).not.toHaveBeenCalled();
});

it("shows the message right under the add field", () => {
  const { inDialog, add } = openInsideForm();

  add("basket weaving");

  const status = inDialog.getByRole("status");
  const resume = inDialog.getByRole("textbox", { name: /resume/i });
  expect(status.compareDocumentPosition(resume) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("scrolls the message into view", () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  const { add } = openInsideForm();

  add("basket weaving");

  expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
});
