import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { Mark } from "@/marks/marks";

const frontend = "Frontend Developer";
// The server judges the cookie by its own clock, so the browser clock is fixed at today.
const DAY = 86_400_000;
const now = Date.now();
const dateText = (time: number) =>
  new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(time);
const today = dateText(now);
const inWeek = dateText(now + 7 * DAY);
const storageKey = "remotable_marks";
const cookie = "remotable_hidden";
const savedJob = {
  title: frontend,
  company: "Northwind",
  keys: ["himalayas:frontend"],
  url: "https://example.com/frontend",
};

const lists = (page: Page) => page.getByRole("group", { name: "Job lists" });
const tab = (page: Page, name: string) => lists(page).getByRole("button", { name, exact: true });
const card = (page: Page, title = frontend) =>
  page.getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
const mark = (page: Page, name: string, title = frontend) =>
  card(page, title).getByRole("button", { name, exact: true });
const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true });

async function saved(page: Page): Promise<Mark[]> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]"), storageKey);
}

async function openFeed(page: Page) {
  await page.goto("/");
  await expect(tab(page, "All 3")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article")).toHaveCount(3);
}

async function hide(page: Page) {
  await mark(page, "Hide").click();
  await expect(card(page)).toHaveCount(0);
  await expect(tab(page, "All 2")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "Hidden 1")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("2 of 2 jobs", { exact: true })).toBeVisible();
}

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ context, page, baseURL }) => {
  await context.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  );
  await page.clock.setFixedTime(now);
});

test("empty lists have counts and hide the feed controls", async ({ page }) => {
  await openFeed(page);
  const buttons = lists(page).getByRole("button");
  await expect(buttons).toHaveText(["All 3", "Later 0", "Applied 0", "Hidden 0"]);
  for (const button of await buttons.all()) await expect(button).toHaveAttribute("type", "button");
  for (const [name, message] of [
    ["Later 0", "No postponed jobs."],
    ["Applied 0", "No applications yet."],
    ["Hidden 0", "No hidden jobs."],
  ] as const) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(tab(page, "All 3")).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(page.getByText("3 of 3 jobs", { exact: true })).toBeHidden();
    await expect(page.getByText("Sort", { exact: true })).toBeHidden();
  }
});

test("undoing a hide restores the card and the feed counts", async ({ page }) => {
  await openFeed(page);
  await hide(page);
  await expect(page.getByText("Job hidden", { exact: true })).toBeVisible();
  await undo(page).click();
  await expect(card(page)).toBeVisible();
  await expect(tab(page, "All 3")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "Hidden 0")).toBeVisible();
  await expect(page.getByText("3 of 3 jobs", { exact: true })).toBeVisible();
  expect(await saved(page)).toEqual([]);
});

test("a hidden job survives reload and opens its verdict from Hidden", async ({ page }) => {
  await openFeed(page);
  await hide(page);
  await page.reload();
  await expect(tab(page, "Hidden 1")).toBeVisible();
  await expect(tab(page, "All 2")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toHaveCount(0);
  await tab(page, "Hidden 1").click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(mark(page, "Hide")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toContainText("Not a fit");
  await card(page)
    .getByRole("button", { name: `Why this verdict: ${frontend}` })
    .click({
      position: { x: 12, y: 12 },
    });
  await expect(page.getByRole("dialog").filter({ hasText: "Northwind" })).toBeVisible();
});

test("Later shows the return date and expires after seven days", async ({ page }) => {
  await openFeed(page);
  await mark(page, "Later").click();
  await expect(card(page)).toHaveCount(0);
  await expect(tab(page, "All 2")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Hidden until ${inWeek}`, { exact: true })).toBeVisible();
  await tab(page, "Later 1").click();
  await expect(mark(page, "Later")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toContainText(`Back on ${inWeek}`);
  await page.evaluate((key) => {
    const marks: Mark[] = JSON.parse(localStorage.getItem(key) ?? "[]");
    localStorage.setItem(
      key,
      JSON.stringify(marks.map((m) => ({ ...m, at: Date.now() - 8 * 86400000 }))),
    );
  }, storageKey);
  await page.reload();
  await expect(tab(page, "Later 0")).toBeVisible();
  await expect(tab(page, "All 3")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toBeVisible();
  await expect(mark(page, "Later")).toHaveAttribute("aria-pressed", "false");
});

test("Applied stays in the feed across reload and a second click clears it", async ({ page }) => {
  await openFeed(page);
  await mark(page, "Applied").click();
  await expect(page.getByText("Marked as applied", { exact: true })).toBeVisible();
  await expect(tab(page, "Applied 1")).toBeVisible();
  await expect(tab(page, "All 3")).toHaveAttribute("aria-pressed", "true");
  expect(await saved(page)).toEqual([{ ...savedJob, kind: "applied", at: now }]);
  await page.reload();
  await expect(mark(page, "Applied")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page)).toContainText(`Applied ${today}`);
  await mark(page, "Applied").click();
  await expect(page.getByText("Mark removed", { exact: true })).toBeVisible();
  await expect(mark(page, "Applied")).toHaveAttribute("aria-pressed", "false");
  await expect(card(page)).not.toContainText(`Applied ${today}`);
  await expect(tab(page, "Applied 0")).toBeVisible();
  expect(await saved(page)).toEqual([]);
});

test("undo restores the previous mark and its time without switching lists", async ({ page }) => {
  await openFeed(page);
  await mark(page, "Applied").click();
  await tab(page, "Applied 1").click();
  await expect(mark(page, "Applied")).toHaveAttribute("aria-pressed", "true");
  await page.clock.setFixedTime(now + DAY);
  await mark(page, "Hide").click();
  await expect(tab(page, "Applied 0")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "Hidden 1")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await undo(page).click();
  await expect(tab(page, "Applied 1")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "Hidden 0")).toBeVisible();
  await expect(card(page)).toContainText(`Applied ${today}`);
  expect(await saved(page)).toEqual([{ ...savedJob, kind: "applied", at: now }]);
});

test("a failed storage write leaves the card and counts alone", async ({ page }) => {
  await page.addInitScript((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException("Full", "QuotaExceededError");
      setItem.call(this, name, value);
    };
  }, storageKey);
  await openFeed(page);
  await mark(page, "Hide").click();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "Your browser did not let us save the mark." });
  await expect(alert).toHaveText("Your browser did not let us save the mark.");
  await expect(undo(page)).toHaveCount(0);
  await expect(mark(page, "Hide")).toHaveAttribute("aria-pressed", "false");
  await expect(tab(page, "All 3")).toBeVisible();
  await expect(tab(page, "Hidden 0")).toBeVisible();
  expect(await saved(page)).toEqual([]);
});

test("saved marks restore a lost cookie and refresh the feed", async ({ page, context }) => {
  await openFeed(page);
  await hide(page);
  await context.clearCookies({ name: cookie });
  await page.reload();
  await expect(tab(page, "Hidden 1")).toBeVisible();
  await expect(page.getByText("2 of 2 jobs", { exact: true })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect((await context.cookies()).find((entry) => entry.name === cookie)?.value).toBeTruthy();
});

test("a missing job keeps its saved link, company, date and buttons", async ({ page }) => {
  await openFeed(page);
  const missing: Mark = {
    title: "Former Engineer",
    company: "Acme",
    url: "https://example.com/gone",
    keys: ["himalayas:gone"],
    kind: "applied",
    at: now,
  };
  await page.evaluate(({ key, missing }) => localStorage.setItem(key, JSON.stringify([missing])), {
    key: storageKey,
    missing,
  });
  await page.reload();
  await tab(page, "Applied 1").click();
  const short = card(page, missing.title);
  await expect(short).toContainText("No longer on the site");
  await expect(short).toContainText(missing.company);
  await expect(short.getByRole("link", { name: missing.title })).toHaveAttribute(
    "href",
    missing.url,
  );
  await expect(short).toContainText(`Applied ${today}`);
  await expect(
    short.getByRole("group", { name: `Your mark: ${missing.title}` }).getByRole("button"),
  ).toHaveText(["Applied", "Later", "Hide"]);
});

test("a failed cards request keeps the saved card usable", async ({ page }) => {
  await openFeed(page);
  await mark(page, "Applied").click();
  await expect(tab(page, "Applied 1")).toBeVisible();
  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.headers()["next-action"]) return route.abort();
    return route.fallback();
  });
  await tab(page, "Applied 1").click();
  await expect(page.getByText("Could not load the full cards.", { exact: true })).toBeVisible();
  await expect(card(page)).toContainText(savedJob.company);
  await expect(card(page)).toContainText(`Applied ${today}`);
  await expect(card(page)).not.toContainText("No longer on the site");
  await expect(card(page).getByRole("link", { name: frontend })).toHaveAttribute(
    "href",
    savedJob.url,
  );
  await mark(page, "Applied").click();
  await expect(page.getByText("No applications yet.", { exact: true })).toBeVisible();
});

test("searching from Hidden switches to the filtered All list", async ({ page }) => {
  await openFeed(page);
  await hide(page);
  await tab(page, "Hidden 1").click();
  const search = page.getByRole("searchbox", { name: "Search by job title or company" });
  await search.fill("Contoso");
  await search.press("Enter");
  await expect(tab(page, "All 1")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "Backend Engineer")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("keyboard hiding focuses the next Hide button, then the previous one at the end", async ({
  page,
}) => {
  await openFeed(page);
  const buttons = page.getByRole("article").getByRole("button", { name: "Hide", exact: true });
  const titles = await page.getByRole("article").getByRole("heading").allTextContents();
  expect(titles).toHaveLength(3);
  await buttons.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("2 of 2 jobs", { exact: true })).toBeVisible();
  await expect(mark(page, "Hide", titles[2])).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tab(page, "All 1")).toBeVisible();
  await expect(mark(page, "Hide", titles[0])).toBeFocused();
});

test("two open pages see each other's marks without reloading", async ({ page, context }) => {
  await openFeed(page);
  const other = await context.newPage();
  await openFeed(other);
  await mark(page, "Applied").click();
  await expect(mark(other, "Applied")).toHaveAttribute("aria-pressed", "true");
  await mark(other, "Hide", "Backend Engineer").click();
  await expect(tab(page, "Hidden 1")).toBeVisible();
  await expect(card(page, "Backend Engineer")).toHaveCount(0);
  await expect(mark(page, "Applied")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(other, "Applied 1")).toBeVisible();
});

async function checkLayout(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(result.violations.map(({ id }) => id).sort()).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`marked feed and Hidden fit the viewport and pass axe in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openFeed(page);
    await mark(page, "Applied").click();
    await expect(card(page)).toContainText(`Applied ${today}`);
    await checkLayout(page);
    await hide(page);
    await tab(page, "Hidden 1").click();
    await expect(
      card(page).getByRole("button", { name: `Why this verdict: ${frontend}` }),
    ).toBeVisible();
    await checkLayout(page);
  });
}
