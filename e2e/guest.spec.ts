import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const card = (page: Page, title: string) =>
  page.getByRole("article").filter({ has: page.getByRole("button", { name: title }) });

async function addSkills(page: Page, names: string[]) {
  await page.getByRole("button", { name: "Add skills" }).click();
  const dialog = page.getByRole("dialog", { name: "Your skills" });
  for (const name of names) {
    await dialog.getByLabel("Add a skill").fill(name);
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Save skills" }).click();
  await expect(dialog).toBeHidden();
}

/** The button covers the whole card and the title link lies over its middle, so click the corner. */
async function openJob(page: Page, title: string) {
  const button = page.getByRole("button", { name: `Why this verdict: ${title}` });
  await button.click({ position: { x: 12, y: 12 } });
}

test.beforeEach(async ({ page, baseURL }) => {
  // Nothing leaves the machine: a scenario must not depend on someone else's site.
  await page.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  );
});

test("search narrows the feed and clearing brings it back", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(3);

  const search = page.getByRole("searchbox", { name: "Search by job title or company" });
  await search.fill("Contoso");
  await search.press("Enter");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(card(page, "Backend Engineer")).toBeVisible();

  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("article")).toHaveCount(3);
});

test("skills change the verdict and survive a reload", async ({ page }) => {
  await page.goto("/");
  await expect(card(page, "Frontend Developer")).toContainText("Not a fit");

  await addSkills(page, ["React", "TypeScript", "Next.js"]);
  await expect(card(page, "Frontend Developer")).toContainText("You fit");
  await expect(card(page, "Backend Engineer")).toContainText("Not a fit");
  // The same skills, but the job is open to US residents only.
  await expect(card(page, "Mobile Developer")).toContainText("Not a fit");

  await page.reload();
  await expect(card(page, "Frontend Developer")).toContainText("You fit");
});

test("a job opens with a cover letter that can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await addSkills(page, ["React", "TypeScript", "Next.js"]);

  await openJob(page, "Frontend Developer");
  const drawer = page.getByRole("dialog").filter({ hasText: "Northwind" });
  await drawer.getByRole("button", { name: "Cover letter" }).click();
  const letter = drawer.getByLabel("Letter text");
  await expect(letter).toHaveValue(/Northwind/);

  await drawer.getByRole("button", { name: "Copy letter" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll("\r\n", "\n")).toBe(await letter.inputValue());

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("the letter goes to the recruiter, not to the accommodation mailbox", async ({ page }) => {
  await page.goto("/");
  await addSkills(page, ["React", "TypeScript", "Next.js"]);
  await openJob(page, "Frontend Developer");
  const drawer = page.getByRole("dialog").filter({ hasText: "Northwind" });
  await drawer.getByRole("button", { name: "Cover letter" }).click();

  const write = drawer.getByRole("link", { name: "Write jobs@northwind.example" });
  await expect(write).toHaveAttribute(
    "href",
    "mailto:jobs@northwind.example?subject=Application%20for%20Frontend%20Developer&body=",
  );
  await expect(drawer.getByRole("link", { name: /access@/ })).toHaveCount(0);
});

test("the job language filter keeps only Russian vacancies", async ({ page }) => {
  await page.goto("/?language=ru");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(card(page, "Backend Engineer")).toBeVisible();
});

test("the chosen language survives a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.locator(".lang-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
});

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function violations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return result.violations.map(({ id }) => id).sort();
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no WCAG violations, ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(3);
    expect(await violations(page)).toEqual([]);

    await openJob(page, "Frontend Developer");
    await expect(page.getByRole("dialog").filter({ hasText: "Northwind" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
