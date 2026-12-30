// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import type { Lang } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { Mark, MarkKind } from "@/marks/marks";

const item: FeedItem = {
  job: {
    source: "himalayas",
    externalId: "1",
    title: "Engineer",
    company: "Example",
    url: "https://example.com/1",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-29T00:00:00Z"),
    skills: [],
  },
  result: {
    verdict: "maybe",
    countryBlocked: false,
    matched: [],
    missingRequired: [],
    missingOptional: [],
  },
};

function render(lang: Lang, kind?: MarkKind, interactive = true) {
  const mark: Mark | undefined = kind && {
    kind,
    keys: ["himalayas:1"],
    title: item.job.title,
    company: item.job.company,
    url: item.job.url,
    at: Date.parse(kind === "later" ? "2026-12-30T12:00:00Z" : "2026-12-28T12:00:00Z"),
  };
  const card = document.createElement("div");
  card.innerHTML = renderToStaticMarkup(
    <JobCard
      item={item}
      lang={lang}
      country="KG"
      onOpen={() => {}}
      mark={mark}
      onMark={interactive ? () => {} : undefined}
    />,
  );
  return card;
}

test("without onMark even a saved mark leaves the card unchanged", () => {
  const plain = render("en", undefined, false);
  const saved = render("en", "applied", false);
  expect(saved.innerHTML).toBe(plain.innerHTML);
  expect(saved.querySelector('[data-mark], [aria-pressed], [role="group"]')).toBeNull();
  expect(saved.querySelectorAll("button")).toHaveLength(1);
});

const kinds = ["applied", "later", "hidden"] as const;
test.each([
  {
    lang: "en" as const,
    group: "Your mark: Engineer",
    labels: ["Applied", "Later", "Hide"],
    dates: ["Applied December 28", "Back on January 6", ""],
  },
  {
    lang: "ru" as const,
    group: "Ваша отметка: Engineer",
    labels: ["Откликнулся", "Отложить", "Скрыть"],
    dates: ["Откликнулся 28 декабря", "Вернётся 6 января", ""],
  },
])("$lang mark controls and source line for every state", ({ lang, group, labels, dates }) => {
  const source =
    render(lang, undefined, false).querySelector(".job-foot")?.textContent?.trim() ?? "";
  expect(source).toBeTruthy();
  for (const kind of [undefined, ...kinds]) {
    const card = render(lang, kind);
    const controls = card.querySelector('[role="group"]');
    expect(controls?.getAttribute("aria-label")).toBe(group);
    const buttons = Array.from(controls?.querySelectorAll("button") ?? []);
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(labels);
    expect(buttons.map((button) => button.getAttribute("data-mark"))).toEqual(kinds);
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual(
      kinds.map((value) => String(value === kind)),
    );
    for (const button of buttons) expect(button.querySelector("svg")).not.toBeNull();
    const date = kind ? dates[kinds.indexOf(kind)] : "";
    const line = card.querySelector(".job-foot")?.textContent?.trim();
    expect(line?.startsWith(source)).toBe(true);
    expect(line?.slice(source.length).trim()).toBe(date);
  }
});
