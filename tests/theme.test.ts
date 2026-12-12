import { describe, expect, test } from "vitest";
import { parseTheme } from "@/app/_components/theme";

describe("parseTheme", () => {
  test("keeps the two known themes", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
  });

  test("anything else means the system decides", () => {
    expect(parseTheme(undefined)).toBeUndefined();
    expect(parseTheme("")).toBeUndefined();
    expect(parseTheme("blue")).toBeUndefined();
    expect(parseTheme("Dark")).toBeUndefined();
  });
});
