// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import { showToast, Toaster } from "@/app/_components/toast";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import { packSend } from "@/letters/pack";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const email = "jobs@example.org";

function packed(send: { email: string | null; telegram: string | null }): FeedItem {
  const [item] = packSend([
    {
      job: {
        source: "himalayas",
        externalId: "1",
        title: "QA Engineer",
        company: "Acme",
        url: "https://example.org/1",
        location: { kind: "worldwide" },
        seniority: [],
        salary: null,
        publishedAt: new Date("2026-12-01"),
        expiresAt: new Date("2027-01-29"),
        skills: [],
      },
      result: {
        verdict: "maybe",
        countryBlocked: false,
        matched: ["React"],
        missingRequired: [],
        missingOptional: [],
      },
      send,
    },
  ]);
  if (!item) throw new Error("Missing packed card");
  return item;
}

function card(onMark: (item: FeedItem, kind: string) => unknown) {
  vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  render(
    <JobCard
      item={packed({ email, telegram: null })}
      country="KG"
      lang="en"
      onOpen={vi.fn()}
      onMark={onMark}
    />,
  );
  const link = screen.getByRole("link", { name: "Write an email" });
  fireEvent.click(link);
  return link;
}

test("card: dismissing the reminder returns focus to the send link", () => {
  const link = card(vi.fn());
  const no = screen.getByRole("button", { name: "Not now" });
  no.focus();
  fireEvent.click(no);
  expect(document.activeElement).toBe(link);
});

test("card: confirming marks from the Applied button, so list focus can be restored", () => {
  let focused: string | null | undefined;
  card(() => {
    focused = document.activeElement?.getAttribute("data-mark");
  });
  fireEvent.click(screen.getByRole("button", { name: "Yes, I applied" }));
  expect(focused).toBe("applied");
});

test("card: the reminder stays when the mark could not be saved", () => {
  card(() => false);
  fireEvent.click(screen.getByRole("button", { name: "Yes, I applied" }));
  expect(screen.getByRole("button", { name: "Yes, I applied" })).toBeTruthy();
});

async function drawer(onMark: (item: FeedItem, kind: string) => unknown = vi.fn()) {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  render(
    <>
      <Toaster />
      <VerdictDrawer
        item={packed({ email, telegram: "@Acme_Hiring" })}
        lang="en"
        country="KG"
        onClose={vi.fn()}
        onMark={onMark}
        loadDescription={async () => `Write to ${email} or @Acme_Hiring in Telegram.`}
      />
    </>,
  );
  return { write, dialog: screen.getByRole("dialog") };
}

test("drawer: dismissing the reminder returns focus to the send link", async () => {
  const { dialog } = await drawer();
  const link = within(dialog).getByRole("link", { name: "Write an email" });
  fireEvent.click(link);
  fireEvent.click(within(dialog).getByRole("button", { name: "Not now" }));
  expect(document.activeElement).toBe(link);
});

test("drawer: the reminder stays when the mark could not be saved", async () => {
  const { dialog } = await drawer(() => false);
  fireEvent.click(within(dialog).getByRole("link", { name: "Write an email" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Yes, I applied" }));
  expect(within(dialog).getByRole("button", { name: "Yes, I applied" })).toBeTruthy();
});

test("drawer: a message from the page shows once, inside the open dialog", async () => {
  const { dialog } = await drawer();
  const undo = vi.fn();
  act(() => showToast("Marked as applied", { action: { label: "Undo", run: undo } }));
  expect(screen.getAllByText("Marked as applied")).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole("button", { name: "Undo" }));
  expect(undo).toHaveBeenCalledOnce();
});

test.each([
  /^Write.*jobs@example\.org/,
  /^@Acme_Hiring$/,
])("drawer: the link under the letter %s copies the text and reminds", async (name) => {
  const { write, dialog } = await drawer();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cover letter" }));
  const box = await within(dialog).findByRole<HTMLTextAreaElement>("textbox");
  fireEvent.change(box, { target: { value: "My own words" } });
  const lower = within(dialog).getByRole("link", { name });
  fireEvent.click(lower);
  expect(write).toHaveBeenCalledWith("My own words");
  // Next to the clicked link, not at the top of the panel.
  const section = lower.closest("section");
  expect(section?.textContent).toContain("Attach your resume before sending.");
});
