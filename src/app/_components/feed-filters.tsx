import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { type Lang, messages } from "@/i18n/messages";
import type { Verdict } from "@/jobs/verdict";
import { countryOptions } from "./countries";
import { type SkillsAccount, SkillsEditor } from "./skills-editor";

const VERDICT_OPTIONS: Verdict[] = ["fit", "maybe", "no"];

type Props = {
  lang: Lang;
  country: string;
  verdicts: Verdict[];
  verdictCounts: Record<Verdict, number>;
  levels: string[];
  seniority: string[];
  skills: string[];
  minSalary?: number | null;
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
  verdictCounts,
  levels,
  seniority,
  skills,
  minSalary,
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
          <select className="select" id="country" name="country" defaultValue={country}>
            {countryOptions(lang).map((option) => (
              <option key={option.code} value={option.code}>
                {option.name}
              </option>
            ))}
          </select>
        </div>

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

        <div className="fgroup">
          <label className="flabel" htmlFor="salary">
            {t.filters.minSalary}
          </label>
          <input
            className="select"
            id="salary"
            name="salary"
            type="number"
            min="0"
            step="10000"
            defaultValue={minSalary ?? ""}
          />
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
