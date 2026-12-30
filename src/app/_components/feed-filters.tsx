import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { JobLanguage, WorkFormat } from "@/jobs/job";
import type { Verdict } from "@/jobs/verdict";
import { countryOptions } from "./countries";
import { workFormatText } from "./format";
import { SalaryField } from "./salary-field";
import { SelectBox } from "./select-box";
import { type SkillsAccount, SkillsEditor } from "./skills-editor";

const VERDICT_OPTIONS: Verdict[] = ["fit", "maybe", "no"];
const FORMAT_OPTIONS = ["remote", "hybrid", "office"] as const;
const AGE_OPTIONS = [3, 7, 14, 30] as const;

type Props = {
  lang: Lang;
  country: string;
  verdicts: Verdict[];
  formats?: WorkFormat[];
  language?: JobLanguage;
  verdictCounts: Record<Verdict, number>;
  levels: string[];
  seniority: string[];
  skills: string[];
  minSalary?: number | null;
  /** The salary as it came in the address, so the field can explain a bad value. */
  salaryText?: string;
  /** Absent or null means any age. */
  maxAgeDays?: number | null;
  /** The signed-in user's resume and account actions. */
  account?: SkillsAccount;
  /** Extra sidebar content that folds into the panel on phones. */
  children?: ReactNode;
};

/** Country, verdict, seniority and skills, inside a native details for phones. */
export function FeedFilters({
  lang,
  country,
  verdicts,
  formats = [],
  language,
  verdictCounts,
  levels,
  seniority,
  skills,
  minSalary,
  salaryText,
  maxAgeDays,
  account,
  children,
}: Props) {
  const t = messages(lang);

  return (
    <details className="filters-details">
      <summary className="filters-summary">
        <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden />
        {t.filters.title}
      </summary>
      <div className="filters-body">
        <div className="fgroup">
          <label className="flabel" htmlFor="country">
            {t.filters.country}
          </label>
          <SelectBox
            className="select"
            id="country"
            name="country"
            defaultValue={country}
            label={t.filters.country}
          >
            {countryOptions(lang).map((option) => (
              <option key={option.code} value={option.code}>
                {option.name}
              </option>
            ))}
          </SelectBox>
        </div>

        <div className="fgroup">
          <label className="flabel" htmlFor="language">
            {t.filters.language}
          </label>
          <SelectBox
            className="select"
            id="language"
            name="language"
            defaultValue={language ?? ""}
            label={t.filters.language}
          >
            <option value="">{t.filters.allLanguages}</option>
            <option value="en">{t.filters.english}</option>
            <option value="ru">{t.filters.russian}</option>
          </SelectBox>
        </div>

        <fieldset className="fgroup">
          <legend className="flabel">{t.filters.format}</legend>
          {FORMAT_OPTIONS.map((option) => (
            <label className="checkrow" key={option}>
              <span className="check">
                <input
                  type="checkbox"
                  name="format"
                  value={option}
                  defaultChecked={formats.includes(option)}
                />
                <svg aria-hidden="true" className="check-tick" viewBox="0 0 10.1668 10.1668">
                  <path pathLength={1} d="M1 5.52L3.92 9.17L9.17 1" />
                </svg>
              </span>
              {workFormatText(option, undefined, lang)}
            </label>
          ))}
        </fieldset>

        <fieldset className="fgroup">
          <legend className="flabel">{t.filters.verdict}</legend>
          {VERDICT_OPTIONS.map((option) => (
            <label className="checkrow" key={option}>
              <span className="check">
                <input
                  type="checkbox"
                  name="verdict"
                  value={option}
                  defaultChecked={verdicts.includes(option)}
                />
                <svg aria-hidden="true" className="check-tick" viewBox="0 0 10.1668 10.1668">
                  <path pathLength={1} d="M1 5.52L3.92 9.17L9.17 1" />
                </svg>
              </span>
              {t.filters[option]}
              <span className="count">{verdictCounts[option]}</span>
            </label>
          ))}
        </fieldset>

        {levels.length > 0 && (
          <fieldset className="fgroup">
            <legend className="flabel">{t.filters.seniority}</legend>
            {levels.map((level) => (
              <label className="checkrow" key={level}>
                <span className="check">
                  <input
                    type="checkbox"
                    name="level"
                    value={level}
                    defaultChecked={seniority.includes(level)}
                  />
                  <svg aria-hidden="true" className="check-tick" viewBox="0 0 10.1668 10.1668">
                    <path pathLength={1} d="M1 5.52L3.92 9.17L9.17 1" />
                  </svg>
                </span>
                {level}
              </label>
            ))}
          </fieldset>
        )}

        <SalaryField lang={lang} minSalary={minSalary} salaryText={salaryText} />

        <div className="fgroup">
          <label className="flabel" htmlFor="age">
            {t.filters.age}
          </label>
          <SelectBox
            className="select"
            id="age"
            name="age"
            defaultValue={maxAgeDays == null ? "" : String(maxAgeDays)}
            label={t.filters.age}
          >
            <option value="">{t.filters.anyAge}</option>
            {AGE_OPTIONS.map((days) => (
              <option key={days} value={days}>
                {t.filters.ageDays(days)}
              </option>
            ))}
          </SelectBox>
        </div>

        <div className="fgroup">
          <span className="flabel">{t.filters.yourSkills}</span>
          <SkillsEditor lang={lang} skills={skills} account={account} />
        </div>

        {children}
      </div>
    </details>
  );
}
