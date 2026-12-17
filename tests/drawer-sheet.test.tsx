// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const item: FeedItem = {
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
    missingRequired: [],
    missingOptional: [],
  },
};

const HEIGHT = 800;
let clock = 0;

function open({ phone = true } = {}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width: 719px"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  clock = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const onClose = vi.fn();
  render(<VerdictDrawer item={item} country="KG" lang="en" onClose={onClose} />);
  const dialog = document.querySelector("dialog") as HTMLDialogElement;
  Object.defineProperty(dialog, "offsetHeight", { configurable: true, value: HEIGHT });
  return { dialog, onClose };
}

const part = (selector: string) => document.querySelector(selector) as HTMLElement;
const pointer = { pointerId: 1, button: 0, isPrimary: true };

function down(target: Element, y: number) {
  fireEvent.pointerDown(target, { ...pointer, clientY: y });
}
function move(target: Element, y: number, after: number) {
  clock += after;
  fireEvent.pointerMove(target, { ...pointer, clientY: y });
}
async function up(target: Element, y: number) {
  await act(async () => {
    fireEvent.pointerUp(target, { ...pointer, clientY: y });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const translate = (element: HTMLElement) => element.style.getPropertyValue("translate");

describe("verdict drawer as a bottom sheet on a phone", () => {
  it("has a grab handle hidden from screen readers", () => {
    open();

    expect(part(".drawer-grab").getAttribute("aria-hidden")).toBe("true");
  });

  it.each([".drawer-grab", ".drawer-cover"])("follows the finger dragging %s", (selector) => {
    const { dialog } = open();

    down(part(selector), 100);
    move(part(selector), 200, 500);

    expect(translate(dialog)).toContain("100px");
  });

  it("closes after a drag past 30% of its height", async () => {
    const { dialog, onClose } = open();

    down(part(".drawer-grab"), 100);
    move(part(".drawer-grab"), 400, 2000);
    await up(part(".drawer-grab"), 400);

    expect(dialog.open).toBe(false);
    expect(onClose).toHaveBeenCalled();
    expect(translate(dialog)).toBe("");
  });

  it("closes after a short fast flick", async () => {
    const { dialog } = open();

    down(part(".drawer-grab"), 100);
    move(part(".drawer-grab"), 200, 100);
    await up(part(".drawer-grab"), 200);

    expect(dialog.open).toBe(false);
  });

  it("springs back after a short slow drag", async () => {
    const { dialog, onClose } = open();

    down(part(".drawer-grab"), 100);
    move(part(".drawer-grab"), 200, 2000);
    await up(part(".drawer-grab"), 200);

    expect(dialog.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(translate(dialog)).toBe("");
  });

  it("does not move up", async () => {
    const { dialog } = open();

    down(part(".drawer-grab"), 300);
    move(part(".drawer-grab"), 100, 100);

    expect(translate(dialog)).not.toContain("-");
    await up(part(".drawer-grab"), 100);
    expect(dialog.open).toBe(true);
  });

  it("springs back when the gesture is cancelled", () => {
    const { dialog } = open();

    down(part(".drawer-grab"), 100);
    move(part(".drawer-grab"), 500, 100);
    fireEvent.pointerCancel(part(".drawer-grab"), pointer);

    expect(dialog.open).toBe(true);
    expect(translate(dialog)).toBe("");
  });

  it("closes on a tap on the handle", async () => {
    const { dialog } = open();

    down(part(".drawer-grab"), 100);
    await up(part(".drawer-grab"), 101);

    expect(dialog.open).toBe(false);
  });

  it("stays open on a tap on the cover", async () => {
    const { dialog } = open();

    down(part(".drawer-cover"), 100);
    await up(part(".drawer-cover"), 100);

    expect(dialog.open).toBe(true);
  });

  it("leaves buttons and the text alone", async () => {
    const { dialog } = open();
    const button = screen.getByRole("button", { name: "Close" });

    down(button, 100);
    move(button, 500, 100);
    expect(translate(dialog)).toBe("");
    await up(button, 500);

    down(part(".drawer-body"), 100);
    move(part(".drawer-body"), 500, 100);
    expect(translate(dialog)).toBe("");
    await up(part(".drawer-body"), 500);

    expect(dialog.open).toBe(true);
  });

  it("does nothing on a wide screen", async () => {
    const { dialog } = open({ phone: false });

    down(part(".drawer-cover"), 100);
    move(part(".drawer-cover"), 500, 100);
    expect(translate(dialog)).toBe("");
    await up(part(".drawer-cover"), 500);

    expect(dialog.open).toBe(true);
  });
});
