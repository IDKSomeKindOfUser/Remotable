// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { showToast, TOAST_MS, Toaster } from "@/app/_components/toast";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

// Firefox cannot transition a closing dialog or popover, so the exit has to play
// while it is still shown. These tests stand in for that running transition.

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

function running(element: HTMLElement) {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  Object.assign(element, { getAnimations: () => [{ finished }] });
  return async () => {
    await act(async () => {
      finish();
      await finished;
    });
  };
}

function openEditor() {
  render(<SkillsEditor lang="en" skills={["React"]} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
  return screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
}

describe("closing the skills dialog", () => {
  const ways: [string, (dialog: HTMLDialogElement) => void][] = [
    ["Cancel", () => fireEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    [
      "the close button",
      (dialog) =>
        fireEvent.click(dialog.querySelector(".skills-dialog-head .icon-btn") as HTMLElement),
    ],
    ["Save", () => fireEvent.click(screen.getByRole("button", { name: "Save skills" }))],
  ];

  it.each(ways)("plays the exit before %s closes it", async (_name, press) => {
    const dialog = openEditor();
    const finish = running(dialog);

    await act(async () => press(dialog));

    expect(dialog.open).toBe(true);
    expect(dialog.classList.contains("is-closing")).toBe(true);

    await finish();

    expect(dialog.open).toBe(false);
    expect(dialog.classList.contains("is-closing")).toBe(false);
  });

  it("holds back the native close on Esc and on a click outside", async () => {
    const dialog = openEditor();
    const finish = running(dialog);
    const cancel = new Event("cancel", { cancelable: true });

    await act(async () => {
      dialog.dispatchEvent(cancel);
    });

    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(true);
    await finish();
    expect(dialog.open).toBe(false);
  });

  it("closes at once when nothing animates", async () => {
    const dialog = openEditor();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));

    expect(dialog.open).toBe(false);
    expect(dialog.classList.contains("is-closing")).toBe(false);
  });

  it("stays open when reopened before the exit ends", async () => {
    const dialog = openEditor();
    const finish = running(dialog);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Edit skills" })));
    await finish();

    expect(dialog.open).toBe(true);
    expect(dialog.classList.contains("is-closing")).toBe(false);
  });
});

describe("leaving toast", () => {
  it("stays in the top layer until its exit ends", async () => {
    vi.useFakeTimers();
    render(<Toaster />);
    const toast = document.querySelector(".t-toast") as HTMLElement;
    const hidePopover = vi.fn();
    Object.assign(toast, { showPopover: vi.fn(), hidePopover });
    await act(async () => showToast("Saved"));
    const finish = running(toast);

    await act(async () => vi.advanceTimersByTime(TOAST_MS + 10));

    expect(toast.classList.contains("is-open")).toBe(false);
    expect(hidePopover).not.toHaveBeenCalled();
    await finish();
    expect(hidePopover).toHaveBeenCalled();
  });
});

const css = readFileSync("src/app/globals.css", "utf8");

/** Bodies of every rule whose selector list contains the selector exactly. */
function rules(selector: string): string {
  const bodies: string[] = [];
  for (const match of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map((part) => part.trim());
    if (selectors.includes(selector)) bodies.push(match[2] ?? "");
  }
  return bodies.join("\n");
}

describe("exit styles and timings", () => {
  it("fades the skills dialog and its backdrop while it is closing", () => {
    expect(rules(".skills-dialog.is-closing")).toMatch(/opacity:\s*0\b/);
    expect(rules(".skills-dialog.is-closing::backdrop")).toMatch(/opacity:\s*0\b/);
  });

  it("slides the job panel in for 400ms and out for 350ms", () => {
    expect(rules(".drawer")).toMatch(/translate 350ms/);
    expect(rules(".drawer[open]")).toMatch(/400ms/);
    expect(rules(".drawer.is-closing")).toMatch(/translate:\s*(100%|0 100%)/);
  });

  it("reveals the letter in 500ms", () => {
    expect(css).toMatch(/letter-reveal 500ms/);
    expect(css).toMatch(/letter-mask 500ms/);
  });

  it("draws the focus ring of fields in 350ms", () => {
    expect(css).not.toMatch(/outline-(color|offset) 180ms/);
    expect(css).toMatch(/outline-color 350ms/);
    expect(css).toMatch(/outline-offset 350ms/);
  });
});
