// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectBox } from "@/app/_components/select-box";

const css = readFileSync("src/app/globals.css", "utf8");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("phone layout", () => {
  it("puts the toast under the header, not over the logo", () => {
    expect(css).toMatch(/top: calc\(72px \+ env\(safe-area-inset-top\)\)/);
  });

  it("keeps the open toast above the reshuffling feed", () => {
    expect(css).toMatch(/html\.vt-feed \.toast\.is-open\s*\{\s*view-transition-name: toast;/);
  });

  it("hides the sort label from view so the results row never wraps", () => {
    expect(css).toMatch(
      /@media \(max-width: 480px\)\s*\{\s*\.sort-label\s*\{[^}]*clip-path: inset\(50%\)/,
    );
  });
});

describe("native styled list that opens upwards", () => {
  function setup(triggerBottom: number) {
    vi.stubGlobal("CSS", { supports: () => true });
    vi.stubGlobal("innerHeight", 700);
    render(
      <SelectBox label="Sort" className="sort-select" defaultValue="a">
        <option value="a">A</option>
        <option value="b">B</option>
        <option value="c">C</option>
      </SelectBox>,
    );
    const select = screen.getByRole("combobox", { name: "Sort" });
    vi.spyOn(select, "getBoundingClientRect").mockReturnValue({
      bottom: triggerBottom,
    } as DOMRect);
    return select;
  }

  it("marks the side before a pointer opens it", () => {
    const select = setup(680);
    fireEvent.pointerDown(select);
    expect(select.getAttribute("data-side")).toBe("top");
  });

  it("marks the side before the keyboard opens it", () => {
    const select = setup(680);
    fireEvent.keyDown(select, { key: "Enter" });
    expect(select.getAttribute("data-side")).toBe("top");
  });

  it("clears the mark when there is room below", () => {
    const select = setup(100);
    fireEvent.pointerDown(select);
    expect(select.hasAttribute("data-side")).toBe(false);
  });

  it("grows the native picker from its bottom edge", () => {
    expect(css).toMatch(
      /select\.sort-select\[data-side="top"\]::picker\(select\)\s*\{\s*transform-origin: bottom/,
    );
  });
});
