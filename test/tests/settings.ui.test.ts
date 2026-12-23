import type { Page } from "@playwright/test";
import { expectNoSidewaysScrolling } from "../app.ts";
import { getLearnLanguageSettings, setLearnLanguageSettings } from "../db.ts";
import { expect, test } from "../fixtures.ts";
import { makeLearnLanguageFail } from "../learn-language.ts";
import { whilePaused } from "../pod.ts";

const profileMenu = (page: Page) => page.getByRole("button", { name: "Profile menu" });
const settingsNavigation = (page: Page) => page.getByRole("navigation", { name: "Settings navigation" });
const extensionKeysHeading = (page: Page) => page.getByRole("heading", { name: "Extension keys", level: 1 });
const learnLanguageHeading = (page: Page) => page.getByRole("heading", { name: "Learn Language", level: 1 });
const sourceGroups = (page: Page) => page.getByRole("group", { name: "Source groups" });
const sourceGroup = (page: Page, name: string) => sourceGroups(page).getByRole("checkbox", { name, exact: true });
const cardType = (page: Page) => page.getByRole("combobox", { name: "Card type" });

// The page retries a failing Learn Language before it gives up, and the API waits
// five seconds for a database connection before a save fails.
const untilGivenUp = { timeout: 15_000 };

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
    await expect(settingsNavigation(page)).toBeVisible();
    await expect(page).toHaveURL("/settings/learn-language");
  });
});

test.describe("settings page", () => {
  test("Opening Settings", async ({ page }) => {
    await page.goto("/");

    await profileMenu(page).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();

    await expect(settingsNavigation(page).getByRole("link")).toHaveText(["Learn Language", "Extension keys"]);
    await expect(settingsNavigation(page).getByRole("link", { name: "Learn Language" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(learnLanguageHeading(page)).toBeVisible();
  });

  test("Extension keys in Settings", async ({ page }) => {
    await page.goto("/settings");

    await settingsNavigation(page).getByRole("link", { name: "Extension keys" }).click();

    await expect(extensionKeysHeading(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "No extension keys yet" })).toBeVisible();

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

    await expect(learnLanguageHeading(page)).toBeVisible();
    await expect(page).toHaveURL("/settings/learn-language");

    await page.goBack();

    await expect(page).toHaveURL("/");
  });
});

test.describe("Learn Language section", () => {
  test("Nothing chosen yet", async ({ page }) => {
    await page.goto("/settings/learn-language");

    await expect(sourceGroups(page).getByRole("checkbox")).toHaveCount(2);
    await expect(sourceGroup(page, "German")).not.toBeChecked();
    await expect(sourceGroup(page, "Swiss German")).not.toBeChecked();
    await expect(cardType(page)).toHaveValue("VOCABULARY");
    await expect(cardType(page).getByRole("option")).toHaveText(["Vocabulary", "Speech", "Grammar", "Simple"]);
  });

  test("Choosing groups and a card type", async ({ page }) => {
    await setLearnLanguageSettings({ sourceGroupIds: ["swiss"], cardType: "SPEECH" });
    await page.goto("/settings/learn-language");
    await expect(sourceGroup(page, "Swiss German")).toBeChecked();

    // The change shows once it is sent, a moment after the click, so the state is
    // awaited instead of checked by `check()`.
    await sourceGroup(page, "German").click();
    await expect(sourceGroup(page, "German")).toBeChecked();
    await sourceGroup(page, "Swiss German").click();
    await expect(sourceGroup(page, "Swiss German")).not.toBeChecked();
    await cardType(page).selectOption("Vocabulary");
    await expect(cardType(page)).toHaveValue("VOCABULARY");
    // Each change saves on its own; the reload shows what the last one saved.
    await expect.poll(getLearnLanguageSettings).toEqual({ sourceGroupIds: ["german"], cardType: "VOCABULARY" });
    await page.reload();

    await expect(sourceGroup(page, "German")).toBeChecked();
    await expect(sourceGroup(page, "Swiss German")).not.toBeChecked();
    await expect(cardType(page)).toHaveValue("VOCABULARY");
  });

  test("Saving fails", async ({ page }) => {
    await page.goto("/settings/learn-language");
    await expect(sourceGroup(page, "German")).not.toBeChecked();

    await whilePaused("db", async () => {
      await sourceGroup(page, "German").click();

      await expect(page.getByRole("alert")).toHaveText("Your change was not saved. Try again.", untilGivenUp);
      await expect(sourceGroup(page, "German")).not.toBeChecked();
    });
  });

  test.describe("on a phone", { tag: "@phone" }, () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("Learn Language on a phone", async ({ page }) => {
      await page.goto("/settings/learn-language");
      await expect(sourceGroup(page, "German")).toBeVisible();

      const navigation = await settingsNavigation(page).boundingBox();
      const heading = await learnLanguageHeading(page).boundingBox();
      expect((navigation?.y ?? 0) + (navigation?.height ?? 0)).toBeLessThanOrEqual(heading?.y ?? 0);

      await sourceGroup(page, "German").click();
      await expect(sourceGroup(page, "German")).toBeChecked();
      await sourceGroup(page, "Swiss German").click();
      await expect(sourceGroup(page, "Swiss German")).toBeChecked();
      await expect.poll(getLearnLanguageSettings).toEqual({ sourceGroupIds: ["german", "swiss"], cardType: "VOCABULARY" });
      await expectNoSidewaysScrolling(page);
    });
  });

  test("Learn Language cannot be reached", async ({ page }) => {
    await makeLearnLanguageFail();

    await page.goto("/settings/learn-language");

    await expect(page.getByRole("alert")).toContainText("Learn Language cannot be reached", untilGivenUp);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(cardType(page)).toHaveCount(0);
  });
});

