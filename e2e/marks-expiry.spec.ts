import { expect, test } from "@playwright/test";

test("a postponed job comes back on an open page when its seven days end", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  const cards = page.getByRole("article");
  const lists = page.getByRole("group", { name: "Job lists" });
  await expect(cards).toHaveCount(3);
  await cards.first().getByRole("button", { name: "Later", exact: true }).click();
  await expect(page.getByText("2 of 2 jobs", { exact: true })).toBeVisible();
  await expect(lists.getByRole("button", { name: "Later 1", exact: true })).toBeVisible();
  // A reload starts the countdown from the saved marks, not from a click.
  await page.reload();
  await expect(lists.getByRole("button", { name: "Later 1", exact: true })).toBeVisible();
  await page.clock.fastForward(7 * 86_400_000 + 1000);
  await expect(page.getByText("3 of 3 jobs", { exact: true })).toBeVisible();
  await expect(cards).toHaveCount(3);
  await expect(lists.getByRole("button", { name: "Later 0", exact: true })).toBeVisible();
});
