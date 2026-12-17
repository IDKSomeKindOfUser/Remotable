import { type Lang, messages } from "@/i18n/messages";
import type { MissingSkill } from "@/jobs/feed";
import { SubtleNumber } from "./subtle-number";

/** The missing skills that appear in the most jobs, as a short sidebar list. */
export function TopMissing({ lang, skills }: { lang: Lang; skills: MissingSkill[] }) {
  if (skills.length === 0) return null;
  const t = messages(lang);

  return (
    <section className="top-missing">
      <h2 className="top-missing-title">{t.topMissing.title}</h2>
      <p className="top-missing-hint">{t.topMissing.hint}</p>
      <ol className="top-missing-list">
        {skills.map((skill) => (
          <li key={skill.name}>
            {skill.name}
            <span className="num">
              <SubtleNumber value={skill.count} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
