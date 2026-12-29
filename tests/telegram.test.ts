import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectTelegram, fromRemotejobss, messages } from "@/sources/telegram";

const remoteit = readFileSync(new URL("fixtures/telegram-remoteit.html", import.meta.url), "utf8");
const remotejobss = readFileSync(
  new URL("fixtures/telegram-remotejobss.html", import.meta.url),
  "utf8",
);

const remoteitUrl = "https://t.me/s/Remoteit";
const remotejobssUrl = "https://t.me/s/remotejobss";

function collect(urls: Partial<Record<string, string>> = {}) {
  const map: Record<string, string> = {
    [remoteitUrl]: remoteit,
    [remotejobssUrl]: remotejobss,
    ...urls,
  };
  return collectTelegram(async (url) => map[url] ?? "");
}

test("a Remoteit post is converted to the common format", async () => {
  const found = await collect({ [remotejobssUrl]: "<html></html>" });
  const { description, ...job } = found.find((item) => item.externalId === "Remoteit/14284") ?? {
    description: "",
  };

  expect(job).toEqual({
    source: "telegram",
    externalId: "Remoteit/14284",
    url: "https://t.me/Remoteit/14284",
    title: "SENIOR ML ENGINEER / DATA SCIENTIST",
    company: "WISEBITS",
    location: { kind: "worldwide" },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-12-08T03:05:58Z"),
    expiresAt: new Date("2026-12-15T03:05:58Z"),
  });
  expect(description).toContain("WISEBITS");
  expect(description).not.toMatch(/<\w|&lt;|&amp;/);
});

test("the @remotejobss channel is not collected", async () => {
  const requested: string[] = [];
  const found = await collectTelegram(async (url) => {
    requested.push(url);
    if (url === remoteitUrl) return remoteit;
    return url === remotejobssUrl ? remotejobss : "";
  });

  expect(requested).toContain(remoteitUrl);
  expect(requested).not.toContain(remotejobssUrl);
  expect(found.filter((job) => job.externalId.startsWith("remotejobss/"))).toEqual([]);
});

test("a remotejobss post is converted with the apply link in the description", () => {
  const post = messages(remotejobss).find((item) => item.id === "remotejobss/13527");
  if (!post) throw new Error("remotejobss/13527 not found");
  const job = fromRemotejobss(post);
  if (!job) throw new Error("remotejobss/13527 is not parsed");

  expect(job).toEqual({
    source: "telegram",
    externalId: "remotejobss/13527",
    url: "https://t.me/remotejobss/13527",
    title: "Janitor Engineer",
    company: "Neutrality",
    description: expect.stringContaining(
      "https://remoteok.com/remote-jobs/remote-janitor-engineer-neutrality-1131716",
    ),
    location: { kind: "unknown" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-08T10:00:05Z"),
    expiresAt: new Date("2026-12-15T10:00:05Z"),
  });
  expect(job.description).not.toMatch(/<\w|&lt;|&amp;/);
});

test("only tech jobs are kept", async () => {
  const post = (id: string, line: string) =>
    [
      '<div class="tgme_widget_message_wrap js-widget_message_wrap">',
      `<div class="tgme_widget_message js-widget_message" data-post="Remoteit/${id}" data-view="x">`,
      `<div class="tgme_widget_message_text js-message_text" dir="auto">${line}</div>`,
      '<a class="tgme_widget_message_date"><time datetime="2026-12-09T03:17:01+00:00" class="time">03:17</time></a>',
      "</div></div>",
    ].join("");
  const page =
    post("99998", "SALES MANAGER | REMOTE GLOBAL | FINTECH") +
    post("99999", "PYTHON DEVELOPER | REMOTE GLOBAL | FINTECH");

  const found = await collect({ [remoteitUrl]: page });

  expect(found.map((job) => job.externalId)).toEqual(["Remoteit/99999"]);
});

test("a country code in the post becomes the list of countries", async () => {
  const page = [
    '<div class="tgme_widget_message_wrap js-widget_message_wrap">',
    '<div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="Remoteit/99999" data-view="x">',
    '<div class="tgme_widget_message_bubble">',
    '<div class="tgme_widget_message_text js-message_text" dir="auto">SENIOR PYTHON DEVELOPER | REMOTE RU | FINTECH</div>',
    '<div class="tgme_widget_message_footer compact js-message_footer">',
    '<div class="tgme_widget_message_info short js-message_info">',
    '<a class="tgme_widget_message_date" href="https://t.me/Remoteit/99999"><time datetime="2026-12-09T03:17:01+00:00" class="time">03:17</time></a>',
    "</div></div></div></div></div>",
  ].join("");

  const found = await collect({ [remoteitUrl]: page, [remotejobssUrl]: "<html></html>" });

  expect(found).toHaveLength(1);
  expect(found[0]?.location).toEqual({ kind: "countries", countries: ["RU"] });
  expect(found[0]?.company).toBe("FINTECH");
});

test("a page without messages is an error", async () => {
  await expect(collectTelegram(async () => "<html><body>Sorry</body></html>")).rejects.toThrow(
    "Telegram changed its page format",
  );
});
