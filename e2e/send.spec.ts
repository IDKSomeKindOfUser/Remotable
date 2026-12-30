import { expect, type Page, test } from "@playwright/test";
import { ABOUT_MAX, DETAILS_KEY, EMPTY_DETAILS } from "../src/letters/details";

const frontend = (page: Page) =>
  page
    .getByRole("article")
    .filter({ has: page.getByRole("button", { name: "Frontend Developer" }) });

test.beforeEach(async ({ page, baseURL }) => {
  await page.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  );
});

test("send from the card with a full Russian profile and mark the vacancy as applied", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const card = frontend(page);
  const link = card.getByRole("link", { name: "Write an email" });
  await expect(link).toBeVisible();
  expect(await page.content()).not.toContain("jobs@northwind.example");

  const about = "Разрабатываю интерфейсы на React и TypeScript. "
    .repeat(8)
    .slice(0, ABOUT_MAX)
    .trim();
  await page.evaluate(
    ({ key, details }) => {
      localStorage.setItem(key, JSON.stringify(details));
      document.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest("a")) event.preventDefault();
      });
    },
    { key: DETAILS_KEY, details: { ...EMPTY_DETAILS, name: "Анна", about } },
  );

  await link.click();
  await expect(link).toHaveAttribute("href", /^mailto:jobs@northwind\.example\?/);
  const mail = new URL(await link.evaluate((anchor: HTMLAnchorElement) => anchor.href));
  expect(mail.searchParams.get("subject")).toBe("Application for Frontend Developer");
  const body = mail.searchParams.get("body")?.replaceAll("\r\n", "\n");
  expect(body).toContain(about);
  expect(body).toContain("Анна");
  // Windows stores clipboard line breaks as CRLF.
  await expect
    .poll(async () =>
      (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n"),
    )
    .toBe(body);
  await expect(card.getByText("Attach your resume before sending.")).toBeVisible();
  const applied = card.getByRole("button", { name: "Applied", exact: true });
  await card.getByRole("button", { name: "Yes, I applied" }).click();
  await expect(applied).toHaveAttribute("aria-pressed", "true");
});

test("the send link fits a 375px screen and has a 44px touch target", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const link = frontend(page).getByRole("link", { name: "Write an email" });
  await expect(link).toBeVisible();
  expect(
    await link.evaluate((element) => element.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("Undo works inside the vacancy window", async ({ page }) => {
  await page.goto("/");
  await frontend(page).getByRole("button", { name: "Frontend Developer" }).click();
  const dialog = page.getByRole("dialog");
  await page.evaluate(() => {
    document.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a")) event.preventDefault();
    });
  });
  await dialog.getByRole("link", { name: "Write an email" }).click();
  await dialog.getByRole("button", { name: "Yes, I applied" }).click();
  // A click on a toast outside the modal dialog would be blocked and time out.
  await dialog.getByRole("button", { name: "Undo" }).click({ timeout: 3000 });
  await expect(dialog.getByRole("link", { name: "Write an email" })).toHaveClass(/btn-primary/);
});
