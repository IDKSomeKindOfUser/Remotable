// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { Toaster } from "@/app/_components/toast";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import { USER_SKILLS_COOKIE } from "@/skills/user-skills";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the editor writes.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

/** Text of every toast that is on screen now. */
const openToasts = () =>
  [...document.querySelectorAll(".t-toast.is-open")].map((toast) => toast.textContent);

async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function save() {
  await click(screen.getByRole("button", { name: "Edit skills" }));
  await click(screen.getByRole("button", { name: "Save skills" }));
}

describe("skills saved toast", () => {
  it("has a live region before anything is announced", () => {
    render(<Toaster />);

    expect(document.querySelector('.t-toast[role="status"]')).not.toBeNull();
    expect(openToasts()).toEqual([]);
  });

  it("appears after saving and leaves three seconds later", async () => {
    vi.useFakeTimers();
    render(
      <>
        <SkillsEditor lang="en" skills={["React"]} />
        <Toaster />
      </>,
    );

    await save();
    expect(openToasts()).toEqual(["Skills saved"]);
    await wait(2900);
    expect(openToasts()).toEqual(["Skills saved"]);
    await wait(200);
    expect(openToasts()).toEqual([]);
  });

  it("speaks Russian", async () => {
    render(
      <>
        <SkillsEditor lang="ru" skills={["React"]} />
        <Toaster />
      </>,
    );

    await click(document.querySelector<HTMLElement>(".linkbtn") as HTMLElement);
    await click(
      document.querySelector<HTMLElement>(".skills-dialog-foot .btn-primary") as HTMLElement,
    );

    expect(openToasts()).toEqual(["Навыки сохранены"]);
  });

  it("stays when the editor that saved leaves the page", async () => {
    const view = render(
      <>
        <SkillsEditor lang="en" skills={["React"]} />
        <Toaster />
      </>,
    );

    await save();
    view.rerender(
      <>
        {null}
        <Toaster />
      </>,
    );

    expect(openToasts()).toEqual(["Skills saved"]);
  });

  it("does not appear when the account could not save", async () => {
    render(
      <>
        <SkillsEditor
          lang="en"
          skills={["React"]}
          account={{ resume: null, onSave: async () => false, onDelete: async () => {} }}
        />
        <Toaster />
      </>,
    );

    await save();

    expect(openToasts()).toEqual([]);
  });
});

const item = {
  job: {
    source: "himalayas",
    externalId: "1",
    url: "https://example.com/jobs/1",
    title: "Frontend Developer",
    company: "Acme",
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
} as FeedItem;

async function openLetter(write: () => Promise<void>) {
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(write);
  render(
    <VerdictDrawer
      item={item}
      country="KG"
      lang="en"
      onClose={() => {}}
      loadDescription={async () => null}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cover letter" }));
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Letter text" })).toBeTruthy());
}

const copy = () => click(document.querySelector<HTMLElement>(".btn-copy") as HTMLElement);

describe("letter copied toast", () => {
  it("appears inside the panel and leaves three seconds later", async () => {
    await openLetter(async () => {});
    vi.useFakeTimers();

    await copy();
    expect(openToasts()).toEqual(["Letter copied"]);
    expect(document.querySelector("dialog .t-toast.is-open")?.getAttribute("role")).toBe("status");
    await wait(3100);
    expect(openToasts()).toEqual([]);
  });

  it("counts three seconds again after a second copy", async () => {
    await openLetter(async () => {});
    vi.useFakeTimers();

    await copy();
    await wait(2000);
    await copy();
    await wait(2000);
    expect(openToasts()).toEqual(["Letter copied"]);
    await wait(1100);
    expect(openToasts()).toEqual([]);
  });

  it("does not appear when copying fails", async () => {
    await openLetter(async () => {
      throw new Error("denied");
    });

    await copy();

    expect(openToasts()).toEqual([]);
  });
});
