import { SlidersHorizontal } from "lucide-react";
import type { Verdict } from "@/jobs/verdict";
import { COUNTRY_OPTIONS } from "./countries";

const VERDICT_OPTIONS: { value: Verdict; label: string }[] = [
  { value: "fit", label: "You fit" },
  { value: "maybe", label: "Worth a try" },
  { value: "no", label: "Not a fit" },
];

type Props = {
  country: string;
  verdicts: Verdict[];
  verdictCounts: Record<Verdict, number>;
  levels: string[];
  seniority: string[];
  skills: string;
};

/** Country, verdict, seniority and skills, inside a native details for phones. */
export function FeedFilters({
  country,
  verdicts,
  verdictCounts,
  levels,
  seniority,
  skills,
}: Props) {
  return (
    <details className="filters-details">
      <summary className="filters-summary">
        <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden />
        Filters
      </summary>
      <div className="filters-body">
        <div className="fgroup">
          <label className="flabel" htmlFor="country">
            Country
          </label>
          <select className="select" id="country" name="country" defaultValue={country}>
            {COUNTRY_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.name}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="fgroup">
          <legend className="flabel">Verdict</legend>
          {VERDICT_OPTIONS.map((option) => (
            <label className="checkrow" key={option.value}>
              <input
                type="checkbox"
                name="verdict"
                value={option.value}
                defaultChecked={verdicts.includes(option.value)}
              />
              {option.label}
              <span className="count">{verdictCounts[option.value]}</span>
            </label>
          ))}
        </fieldset>

        {levels.length > 0 && (
          <fieldset className="fgroup">
            <legend className="flabel">Seniority</legend>
            {levels.map((level) => (
              <label className="checkrow" key={level}>
                <input
                  type="checkbox"
                  name="level"
                  value={level}
                  defaultChecked={seniority.includes(level)}
                />
                {level}
              </label>
            ))}
          </fieldset>
        )}

        <div className="fgroup">
          <label className="flabel" htmlFor="skills">
            Your skills
          </label>
          <input
            className="text-input"
            id="skills"
            name="skills"
            type="text"
            defaultValue={skills}
            placeholder="React, Node.js, SQL"
            aria-describedby="skills-hint"
          />
          <p className="helper" id="skills-hint">
            Comma separated. Resume import comes later.
          </p>
        </div>

        <button className="btn-primary apply-button" type="submit">
          Apply
        </button>
      </div>
    </details>
  );
}
