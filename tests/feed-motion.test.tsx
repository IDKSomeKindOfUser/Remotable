// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobList } from "@/app/_components/job-list";
import type { FeedItem } from "@/jobs/feed";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
  document.documentElement.className = "";
});

function item(id: string): FeedItem {
  return {
    job: {
      source: "himalayas",
      externalId: id,
      url: `https://example.com/jobs/${id}`,
      title: `Developer ${id}`,
      company: `Acme ${id}`,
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
      missingRequired: [],
      missingOptional: [],
    },
  };
}

/** What the browser does: the old picture is taken first, the update runs later. */
function mockTransitions() {
  const runs: { update: () => void; finish: () => Promise<void> }[] = [];
  const start = vi.fn((callback: () => void) => {
    let done = () => {};
    const finished = new Promise<void>((resolve) => {
      done = resolve;
    });
    const run = {
      update: () => act(() => callback()),
      finish: async () => {
        await act(async () => {
          done();
          await finished;
        });
      },
    };
    runs.push(run);
    return { finished, ready: Promise.resolve(), updateCallbackDone: Promise.resolve() };
  });
  Object.defineProperty(document, "startViewTransition", { configurable: true, value: start });
  return { start, runs };
}

function run<T>(runs: T[], index: number): T {
  const found = runs[index];
  if (found === undefined) throw new Error(`no transition number ${index + 1}`);
  return found;
}

const name = (element: Element | null) =>
  (element as HTMLElement).style.getPropertyValue("view-transition-name");
const card = (title: string) =>
  [...document.querySelectorAll<HTMLElement>(".job-card")].find(
    (element) => element.querySelector(".job-title")?.textContent === title,
  ) as HTMLElement;
const titles = () =>
  [...document.querySelectorAll(".job-card .job-title")].map((heading) => heading.textContent);
const openButton = (title: string) =>
  screen.getByRole("button", { name: new RegExp(title), hidden: true });
const dialog = () => document.querySelector("dialog") as HTMLDialogElement;

describe("card morphs into the drawer", () => {
  it("names the card first, then the drawer, then nothing", async () => {
    const { start, runs } = mockTransitions();
    render(<JobList items={[item("1"), item("2")]} country="KG" lang="en" />);

    fireEvent.click(openButton("Developer 1"));

    expect(start).toHaveBeenCalledTimes(1);
    const origin = card("Developer 1");
    expect(name(origin)).toBe("box");
    expect(name(origin.querySelector(".card-cover"))).toBe("cover");
    expect(name(origin.querySelector(".card-mark"))).toBe("mark");
    expect(name(card("Developer 2"))).toBe("");
    expect(dialog().open).toBe(false);
    expect(document.documentElement.classList.contains("vt-morph")).toBe(true);

    run(runs, 0).update();

    expect(dialog().open).toBe(true);
    expect(name(dialog())).toBe("box");
    expect(name(dialog().querySelector(".drawer-cover"))).toBe("cover");
    expect(name(dialog().querySelector(".drawer-mark"))).toBe("mark");
    expect(name(origin)).toBe("");
    expect(name(origin.querySelector(".card-cover"))).toBe("");
    expect(name(origin.querySelector(".card-mark"))).toBe("");

    await run(runs, 0).finish();

    expect(name(dialog())).toBe("");
    expect(name(dialog().querySelector(".drawer-cover"))).toBe("");
    expect(name(dialog().querySelector(".drawer-mark"))).toBe("");
    expect(document.documentElement.classList.contains("vt-morph")).toBe(false);
  });

  it.each(["Close", "Back"])("morphs back on %s and returns focus to the card", async (label) => {
    const { runs } = mockTransitions();
    render(<JobList items={[item("1")]} country="KG" lang="en" />);
    fireEvent.click(openButton("Developer 1"));
    run(runs, 0).update();
    await run(runs, 0).finish();

    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(runs).toHaveLength(2);
    expect(dialog().open).toBe(true);
    expect(name(dialog())).toBe("box");
    const origin = card("Developer 1");

    run(runs, 1).update();

    expect(dialog().open).toBe(false);
    expect(name(dialog())).toBe("");
    expect(name(origin)).toBe("box");
    expect(name(origin.querySelector(".card-cover"))).toBe("cover");
    expect(name(origin.querySelector(".card-mark"))).toBe("mark");

    await run(runs, 1).finish();

    expect(name(origin)).toBe("");
    expect(name(origin.querySelector(".card-mark"))).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(openButton("Developer 1")));
  });

  it("morphs back when Escape cancels the dialog", async () => {
    const { runs } = mockTransitions();
    render(<JobList items={[item("1")]} country="KG" lang="en" />);
    fireEvent.click(openButton("Developer 1"));
    run(runs, 0).update();
    await run(runs, 0).finish();

    const cancel = new Event("cancel", { cancelable: true });
    act(() => {
      dialog().dispatchEvent(cancel);
    });

    expect(cancel.defaultPrevented).toBe(true);
    expect(runs).toHaveLength(2);
    run(runs, 1).update();
    expect(dialog().open).toBe(false);
  });

  it("opens and closes as before without view transitions", async () => {
    render(<JobList items={[item("1")]} country="KG" lang="en" />);

    fireEvent.click(openButton("Developer 1"));
    expect(dialog().open).toBe(true);
    expect(name(card("Developer 1"))).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(dialog().open).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(openButton("Developer 1")));
  });

  it("does not move anything with reduced motion", () => {
    const { start } = mockTransitions();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion: reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { rerender } = render(<JobList items={[item("1")]} country="KG" lang="en" />);

    rerender(<JobList items={[item("2")]} country="KG" lang="en" />);
    expect(titles()).toEqual(["Developer 2"]);

    fireEvent.click(openButton("Developer 2"));
    expect(dialog().open).toBe(true);
    expect(start).not.toHaveBeenCalled();
  });
});

describe("feed reshuffles when the filters change", () => {
  it("does not start a transition on the first render", () => {
    const { start } = mockTransitions();
    render(<JobList items={[item("1")]} country="KG" lang="en" />);

    expect(start).not.toHaveBeenCalled();
    expect(titles()).toEqual(["Developer 1"]);
  });

  it("keeps the old cards until the old picture is taken", async () => {
    const { start, runs } = mockTransitions();
    const { rerender } = render(<JobList items={[item("1"), item("2")]} country="KG" lang="en" />);

    rerender(<JobList items={[item("2"), item("3")]} country="KG" lang="en" />);

    expect(start).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual(["Developer 1", "Developer 2"]);
    expect(name(card("Developer 1"))).toBe("card-himalayas-1");
    const stays = name(card("Developer 2"));
    expect(stays).toBe("card-himalayas-2");
    expect(document.documentElement.classList.contains("vt-feed")).toBe(true);

    run(runs, 0).update();

    expect(titles()).toEqual(["Developer 2", "Developer 3"]);
    expect(name(card("Developer 2"))).toBe(stays);
    expect(name(card("Developer 3"))).toBe("card-himalayas-3");

    await run(runs, 0).finish();

    expect(name(card("Developer 2"))).toBe("");
    expect(name(card("Developer 3"))).toBe("");
    expect(document.documentElement.classList.contains("vt-feed")).toBe(false);
  });

  it("makes a safe transition name from any id", () => {
    mockTransitions();
    const { rerender } = render(<JobList items={[item("a/b.c 1")]} country="KG" lang="en" />);

    rerender(<JobList items={[item("2")]} country="KG" lang="en" />);

    expect(name(card("Developer a/b.c 1"))).toBe("card-himalayas-a_b_c_1");
  });

  it("shows new items at once without view transitions", () => {
    const { rerender } = render(<JobList items={[item("1")]} country="KG" lang="en" />);

    rerender(<JobList items={[item("2")]} country="KG" lang="en" />);

    expect(titles()).toEqual(["Developer 2"]);
    expect(name(card("Developer 2"))).toBe("");
  });
});
