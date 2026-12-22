import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const profileMenu = (page: Page) => page.getByRole("button", { name: "Profile menu" });
const settingsNavigation = (page: Page) => page.getByRole("navigation", { name: "Settings navigation" });
const extensionKeysHeading = (page: Page) => page.getByRole("heading", { name: "Extension keys", level: 1 });

test.describe("profile menu", () => {
  test("Avatar shows the initials", async ({ page }) => {
    await page.goto("/");

    await expect(profileMenu(page)).toHaveText("TU");
  });

  test("Menu leads to Settings", async ({ page }) => {
    await page.goto("/");

    await profileMenu(page).click();
    const menu = page.getByRole("menu");
    await expect(menu).toContainText("Test User");
    await menu.getByRole("menuitem", { name: "Settings" }).click();

    await expect(menu).toBeHidden();
    await expect(settingsNavigation(page).getByRole("link", { name: "Extension keys" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(extensionKeysHeading(page)).toBeVisible();
    await expect(page).toHaveURL("/settings/extension-keys");
  });
});

test.describe("settings page", () => {
  test("Extension keys in Settings", async ({ page }) => {
    await page.goto("/settings");

    await settingsNavigation(page).getByRole("link", { name: "Extension keys" }).click();

    await expect(extensionKeysHeading(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "No extension keys yet" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["Films"]);

    await page.reload();

    await expect(extensionKeysHeading(page)).toBeVisible();
  });

  test("Earlier extension keys address", async ({ page }) => {
    await page.goto("/");
    await page.goto("/extension-keys");

    await expect(extensionKeysHeading(page)).toBeVisible();
    await expect(page).toHaveURL("/settings/extension-keys");

    await page.goBack();

    await expect(page).toHaveURL("/");
  });

  test("Settings without a section opens the first one", async ({ page }) => {
    await page.goto("/");
    await page.goto("/settings");

    await expect(extensionKeysHeading(page)).toBeVisible();
    await expect(page).toHaveURL("/settings/extension-keys");

    await page.goBack();

    await expect(page).toHaveURL("/");
  });
});
