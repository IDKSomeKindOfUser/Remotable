"use client";

import { useId, useState } from "react";
import { type Lang, messages } from "@/i18n/messages";
import { checkSalary } from "@/jobs/salary-input";

type Props = {
  lang: Lang;
  minSalary?: number | null;
  salaryText?: string;
};

/** The minimum salary input, which reports what is wrong after the visitor commits a value. */
export function SalaryField({ lang, minSalary, salaryText }: Props) {
  const t = messages(lang);
  const errorId = useId();
  const initial = salaryText ?? (minSalary == null ? "" : String(minSalary));
  const [text, setText] = useState(initial);
  const [error, setError] = useState<"nan" | "low" | null>(() => checkSalary(initial).error);

  const [shaking, setShaking] = useState(false);

  const commit = (value: string) => {
    const next = checkSalary(value).error;
    setError(next);
    setShaking(next !== null);
  };

  const message =
    error === "low" ? t.filters.salaryLow : error === "nan" ? t.filters.salaryNan : "";

  return (
    <div className="fgroup">
      <label className="flabel" htmlFor="salary">
        {t.filters.minSalary}
      </label>
      <input
        className={shaking ? "text-input shake" : "text-input"}
        id="salary"
        name="salary"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        aria-invalid={error !== null ? "true" : undefined}
        aria-describedby={errorId}
        onChange={(event) => {
          const value = event.target.value;
          setText(value);
          setShaking(false);
          if (error !== null) setError(checkSalary(value).error);
        }}
        onBlur={(event) => commit(event.target.value)}
        onAnimationEnd={() => setShaking(false)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(event.currentTarget.value);
        }}
      />
      <div
        className={error !== null ? "field-error is-shown" : "field-error"}
        id={errorId}
        aria-live="polite"
      >
        <p>{message}</p>
      </div>
    </div>
  );
}
