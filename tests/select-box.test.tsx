// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectBox } from "@/app/_components/select-box";

// Firefox and Safari have no `appearance: base-select`, so their list cannot be styled or
// animated. There the native <select> stays as the form value and our own list is shown.

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function browser({ baseSelect = false, finePointer = true } = {}) {
  // happy-dom hands out a new CSS object on every read, so the whole global is replaced.
  vi.stubGlobal("CSS", { supports: () => baseSelect });
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query.includes("pointer: fine") ? finePointer : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function setup(options?: Parameters<typeof browser>[0]) {
  browser(options);
  const changed = vi.fn();
  render(
    <form onChange={(event) => changed(new FormData(event.currentTarget).get("sort"))}>
      <SelectBox label="Sort" className="sort-select" id="sort" name="sort" defaultValue="fit">
        <option value="fit">Best match</option>
        <option value="new">Newest</option>
        <option value="salary">Highest salary</option>
      </SelectBox>
      <button type="button">elsewhere</button>
    </form>,
  );
  const native = document.querySelector("select") as HTMLSelectElement;
  return { native, changed };
}

const trigger = () => screen.getByRole("combobox", { name: "Sort" });
const expanded = () => trigger().getAttribute("aria-expanded");
const key = (value: string) => fireEvent.keyDown(trigger(), { key: value });
const active = () =>
  document.getElementById(trigger().getAttribute("aria-activedescendant") ?? "")?.textContent;

describe("where the browser styles <select> itself", () => {
  it("leaves the native select alone", () => {
    const { native } = setup({ baseSelect: true });

    expect(trigger()).toBe(native);
    expect(screen.queryByRole("listbox", { hidden: true })).toBeNull();
  });
});

describe("on a touch screen", () => {
  it("keeps the native picker", () => {
    const { native } = setup({ finePointer: false });

    expect(trigger()).toBe(native);
  });
});

describe("own list", () => {
  it("shows the current choice and hides the native select from people", () => {
    const { native } = setup();

    expect(trigger()).not.toBe(native);
    expect(trigger().textContent).toContain("Best match");
    expect(native.getAttribute("aria-hidden")).toBe("true");
    expect(native.tabIndex).toBe(-1);
    expect(expanded()).toBe("false");
  });

  it("opens on click and marks the selected option", () => {
    setup();

    fireEvent.click(trigger());

    expect(expanded()).toBe("true");
    const options = screen
      .getAllByRole("option", { name: /.+/ })
      .filter((o) => o.tagName !== "OPTION");
    expect(options.map((o) => o.textContent)).toEqual(["Best match", "Newest", "Highest salary"]);
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    expect(active()).toBe("Best match");
  });

  it("picking an option changes the form value and closes", () => {
    const { native, changed } = setup();
    fireEvent.click(trigger());

    fireEvent.click(screen.getByText("Newest", { selector: "[role=option]" }));

    expect(native.value).toBe("new");
    expect(changed).toHaveBeenCalledWith("new");
    expect(trigger().textContent).toContain("Newest");
    expect(expanded()).toBe("false");
  });

  it("works from the keyboard", () => {
    const { native } = setup();

    key("ArrowDown");
    expect(expanded()).toBe("true");
    key("ArrowDown");
    expect(active()).toBe("Newest");
    key("End");
    expect(active()).toBe("Highest salary");
    key("Home");
    expect(active()).toBe("Best match");
    key("h");
    expect(active()).toBe("Highest salary");
    key("Enter");

    expect(native.value).toBe("salary");
    expect(expanded()).toBe("false");
  });

  it("Escape and a click outside close without changing", () => {
    const { native, changed } = setup();

    fireEvent.click(trigger());
    key("ArrowDown");
    key("Escape");
    expect(expanded()).toBe("false");

    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole("button", { name: "elsewhere" }));
    expect(expanded()).toBe("false");
    expect(native.value).toBe("fit");
    expect(changed).not.toHaveBeenCalled();
  });

  it("follows a value set on the native select", () => {
    const { native } = setup();

    fireEvent.change(native, { target: { value: "salary" } });

    expect(trigger().textContent).toContain("Highest salary");
  });
});

describe("own list styles", () => {
  const css = readFileSync("src/app/globals.css", "utf8");

  it("animates in and out without relying on display", () => {
    expect(css).toMatch(/\.select-list\b/);
    expect(css).toMatch(/visibility 150ms/);
  });

  it("grows from the bottom edge when it opens upwards", () => {
    expect(css).toMatch(/data-side=["']top["'][^{]*\{[^}]*transform-origin:\s*bottom/);
  });
});
