import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8").replace(/\r\n/g, "\n");

/** Bodies of the rules whose selector list names the selector exactly. */
function rules(selector: string): string {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((match) => (match[1] ?? "").split(",").some((part) => part.trim() === selector))
    .map((match) => match[2])
    .join("\n");
}

describe("focus motion", () => {
  const fields = [".text-input", ".textarea", ".search-field", "select.select", ".sort-select"];

  it.each(fields)("%s animates its focus ring", (field) => {
    const transition = /transition:([^;]+);/.exec(rules(field))?.[1] ?? "";

    expect(transition).toContain("outline-color");
  });

  it.each([
    ".text-input:focus-visible",
    ".textarea:focus-visible",
    ".search-field:focus-within",
    "select.select:focus-visible",
    ".sort-select:focus-visible",
  ])("%s shows the ring", (field) => {
    expect(rules(field)).toMatch(/outline(-color)?:[^;]*var\(--ink\)/);
  });
});

describe("dropdown motion", () => {
  it("opts into the styleable select only where the browser has it", () => {
    expect(css).toMatch(/@supports \(appearance: base-select\)/);
    expect(css).toContain("::picker(select)");
  });

  it("animates the list both ways", () => {
    expect(css).toMatch(/:open::picker\(select\)/);
    expect(css).toMatch(/display [^,;]*allow-discrete/);
    expect(css).toMatch(/@starting-style[\s\S]{0,200}:open::picker\(select\)/);
  });
});

describe("new motion and reduced motion", () => {
  it.each([".skills-drop", ".field-error"])("%s moves only without a preference", (selector) => {
    const outside = css.split("@media (prefers-reduced-motion: no-preference)");
    expect(outside.length).toBeGreaterThan(1);
    expect(outside.slice(1).join("")).toContain(selector);
  });
});
