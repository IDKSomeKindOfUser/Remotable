import type { MissingSkill } from "@/jobs/feed";

/** The missing skills that appear in the most jobs, as a short sidebar list. */
export function TopMissing({ skills }: { skills: MissingSkill[] }) {
  if (skills.length === 0) return null;

  return (
    <section className="top-missing">
      <h2 className="top-missing-title">Skills you are missing</h2>
      <p className="top-missing-hint">Most common gaps in the jobs shown</p>
      <ol className="top-missing-list">
        {skills.map((skill) => (
          <li key={skill.name}>
            {skill.name}
            <span className="num">{skill.count}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
