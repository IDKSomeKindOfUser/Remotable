import { afterEach, expect, test, vi } from "vitest";
import { extractSkills } from "@/skills/extract";
import { collectEpam } from "@/sources/epam";

afterEach(() => vi.useRealTimers());

const posting = {
  uid: "one",
  name: "Senior Data Engineer",
  country: [{ name: "Kyrgyzstan" }],
  vacancy_type: "Remote",
  created_at: "2026-11-20T10:05:19.577Z",
  is_expired: false,
  is_hidden: false,
  seo: { url: "/en/vacancy/one" },
  description: "<p>Join the data team.</p>",
  contact_email: ["name@example.org"],
  category: {
    responsibilities: ["Design reliable pipelines"],
    requirements: ["Strong Python", "PostgreSQL in production"],
    nice_to_have: ["Docker"],
    technologies: null,
  },
};

async function collect(job: unknown) {
  const [found] = await collectEpam(async (url) => {
    if (!url.endsWith("/jobs/kyrgyzstan")) throw new Error("offline");
    return `<script id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps: { jobs: { jobs: [job] } } } })}</script>`;
  });
  if (!found) throw new Error("Missing EPAM job");
  return found;
}

test("EPAM skills come from the posting, with the optional ones marked", async () => {
  const job = await collect(posting);
  expect(extractSkills(job.title, job.description)).toEqual(
    expect.arrayContaining([
      { name: "Python", required: true },
      { name: "PostgreSQL", required: true },
      { name: "Docker", required: false },
    ]),
  );
  expect(job.description).not.toContain("name@example.org");
});

test("an unexpected description keeps the EPAM job", async () => {
  expect((await collect({ ...posting, category: "changed", description: 5 })).description).toBe("");
});

test("one or two missed nightly runs do not remove EPAM jobs", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-24T03:17:00Z"), toFake: ["Date"] });
  expect((await collect(posting)).expiresAt.toISOString()).toBe("2026-12-27T03:17:00.000Z");
});
