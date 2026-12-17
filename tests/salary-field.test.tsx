// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedFilters } from "@/app/_components/feed-filters";
import { checkSalary, MIN_SALARY } from "@/jobs/salary-input";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

function renderSalary(props: Partial<ComponentProps<typeof FeedFilters>> = {}) {
  render(
    <form aria-label="feed">
      <FeedFilters
        lang="en"
        country="KG"
        verdicts={[]}
        verdictCounts={{ fit: 0, maybe: 0, no: 0 }}
        levels={[]}
        seniority={[]}
        skills={[]}
        {...props}
      />
    </form>,
  );
  return screen.getByLabelText<HTMLInputElement>(/Minimum yearly salary/);
}

const message = (input: HTMLInputElement) =>
  document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent ?? "";

function commit(input: HTMLInputElement, value: string) {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe("checkSalary", () => {
  it("accepts an amount from the minimum, with spaces or commas", () => {
    expect(MIN_SALARY).toBe(1000);
    expect(checkSalary("1000")).toEqual({ value: 1000, error: null });
    expect(checkSalary(" 60 000 ")).toEqual({ value: 60000, error: null });
    expect(checkSalary("60,000")).toEqual({ value: 60000, error: null });
  });

  it("treats an empty field as no filter and no error", () => {
    expect(checkSalary("  ")).toEqual({ value: null, error: null });
  });

  it("names what is wrong", () => {
    expect(checkSalary("20")).toEqual({ value: null, error: "low" });
    expect(checkSalary("0")).toEqual({ value: null, error: "low" });
    for (const raw of ["abc", "12k", "-5000", "1e5", "10.5"]) {
      expect(checkSalary(raw)).toEqual({ value: null, error: "nan" });
    }
  });
});

describe("salary field", () => {
  it("is a text field with a numeric keyboard, so letters can be reported", () => {
    const input = renderSalary();

    expect(input.type).toBe("text");
    expect(input.inputMode).toBe("numeric");
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("says nothing while the first digits are typed", () => {
    const input = renderSalary();

    fireEvent.change(input, { target: { value: "2" } });

    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("turns invalid and names the minimum", () => {
    const input = renderSalary();

    commit(input, "20");

    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(message(input)).toBe("The minimum is $1,000 a year");
  });

  it("asks for digits", () => {
    const input = renderSalary();

    commit(input, "abc");

    expect(message(input)).toBe("Enter a number, digits only");
  });

  it("checks on Enter too", () => {
    const input = renderSalary();

    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("clears the error as soon as the value becomes valid", () => {
    const input = renderSalary();
    commit(input, "20");

    fireEvent.change(input, { target: { value: "2000" } });

    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(message(input)).toBe("");
    expect(document.querySelector(".field-error.is-shown")).toBeNull();
  });

  it("shows the error at once for a bad value that came from the address", () => {
    const input = renderSalary({ salaryText: "20" });

    expect(input.value).toBe("20");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector(".field-error.is-shown")).not.toBeNull();
  });

  it("speaks Russian", () => {
    render(
      <form>
        <FeedFilters
          lang="ru"
          country="KG"
          verdicts={[]}
          verdictCounts={{ fit: 0, maybe: 0, no: 0 }}
          levels={[]}
          seniority={[]}
          skills={[]}
          salaryText="20"
        />
      </form>,
    );

    expect(screen.getByText("Минимум — 1 000 $ в год")).toBeTruthy();
  });
});

describe("salary error shake", () => {
  it("shakes when a bad value is committed, not while typing, and stops once fixed", () => {
    const input = renderSalary();

    fireEvent.change(input, { target: { value: "20" } });
    expect(input.classList.contains("shake")).toBe(false);

    fireEvent.blur(input);
    expect(input.classList.contains("shake")).toBe(true);

    fireEvent.change(input, { target: { value: "2000" } });
    expect(input.classList.contains("shake")).toBe(false);
  });

  it("does not shake a bad value that came with the address", () => {
    const input = renderSalary({ salaryText: "20" });

    expect(input.classList.contains("shake")).toBe(false);
  });
});
