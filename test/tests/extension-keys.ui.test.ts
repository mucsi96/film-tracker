import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { expectNoSidewaysScrolling, tableData } from "../app.ts";
import { submitCapture } from "../capture.ts";
import { createExtensionKey, getExtensionKeyRecords } from "../db.ts";
import { expect, test } from "../fixtures.ts";

const keyTable = (page: Page) => page.getByRole("table");
const nameField = (page: Page) => page.getByRole("textbox", { name: "Name" });
const createButton = (page: Page) => page.getByRole("button", { name: "Create key" });
const createdDialog = (page: Page) => page.getByRole("dialog", { name: "Key created" });
const keyField = (page: Page) => page.getByRole("textbox", { name: "Key" });

/** Today's date as the page shows it, in the browser's locale and time zone (playwright.config.ts). */
function today(): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/Berlin" }).format(new Date());
}

test.describe("extension keys page", () => {
  test("is reached through the profile menu", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Profile menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await page.getByRole("navigation", { name: "Settings navigation" }).getByRole("link", { name: "Extension keys" }).click();

    await expect(page.getByRole("heading", { name: "Extension keys", level: 1 })).toBeVisible();
    await expect(page).toHaveURL("/settings/extension-keys");

    await page.getByRole("banner").getByRole("link", { name: "Film Tracker" }).click();

    await expect(page.getByRole("heading", { name: "Films", level: 1 })).toBeVisible();
  });

  test("shows that there are no keys yet", async ({ page }) => {
    await page.goto("/settings/extension-keys");

    await expect(page.getByRole("heading", { name: "No extension keys yet" })).toBeVisible();
  });

  test("lists keys with their name, creation and last use, newest first", async ({ page }) => {
    await createExtensionKey({
      name: "Laptop",
      key: "laptop-key",
      createdAt: "2026-11-02T08:00:00Z",
      lastUsedAt: "2026-12-01T19:45:00Z",
    });
    await createExtensionKey({ name: "Windows Chrome", key: "desktop-key", createdAt: "2026-12-10T09:30:00Z" });

    await page.goto("/settings/extension-keys");

    await expect
      .poll(() => tableData(keyTable(page)))
      .toEqual([
        { Name: "Windows Chrome", Created: "10 Dec 2026, 10:30", "Last used": "Never", Actions: "Revoke" },
        { Name: "Laptop", Created: "2 Nov 2026, 09:00", "Last used": "1 Dec 2026, 20:45", Actions: "Revoke" },
      ]);
  });
});

test.describe("creating a key", () => {
  test("shows the new key once, with a copy action", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/settings/extension-keys");

    await nameField(page).fill("Windows Chrome");
    await createButton(page).click();

    await expect(createdDialog(page)).toBeVisible();
    const key = await keyField(page).inputValue();
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await getExtensionKeyRecords()).toEqual([
      {
        name: "Windows Chrome",
        keyHash: createHash("sha256").update(key).digest("hex"),
        record: expect.not.stringContaining(key),
      },
    ]);

    await createdDialog(page).getByRole("button", { name: "Copy" }).click();

    await expect(createdDialog(page).getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);

    await createdDialog(page).getByRole("button", { name: "Done" }).click();

    await expect(createdDialog(page)).toBeHidden();
    await expect(keyField(page)).toHaveCount(0);
    await expect(nameField(page)).toHaveValue("");
    await expect
      .poll(() => tableData(keyTable(page)))
      .toEqual([{ Name: "Windows Chrome", Created: expect.stringContaining(today()), "Last used": "Never", Actions: "Revoke" }]);

    await page.reload();

    await expect(page.getByRole("cell", { name: "Windows Chrome" })).toBeVisible();
    await expect(keyField(page)).toHaveCount(0);
  });

  test("requires a name", async ({ page }) => {
    await page.goto("/settings/extension-keys");

    await nameField(page).fill("   ");
    await createButton(page).click();

    await expect(nameField(page)).toHaveAccessibleErrorMessage("Enter a name for the key.");
    await expect(createdDialog(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "No extension keys yet" })).toBeVisible();
    expect(await getExtensionKeyRecords()).toEqual([]);

    await nameField(page).fill("Windows Chrome");
    await createButton(page).click();

    await expect(createdDialog(page)).toBeVisible();
  });
});

test.describe("using and revoking a key", () => {
  test("a new key works for the extension, shows its last use and stops working once revoked", async ({ page }) => {
    await page.goto("/settings/extension-keys");
    await nameField(page).fill("Windows Chrome");
    await createButton(page).click();
    const key = await keyField(page).inputValue();
    await createdDialog(page).getByRole("button", { name: "Done" }).click();

    expect((await submitCapture(key)).status).toBe(200);
    await page.reload();

    const row = page.getByRole("row", { name: /Windows Chrome/ });
    await expect(row.getByRole("cell").nth(2)).toContainText(today());

    await row.getByRole("button", { name: "Revoke" }).click();
    const confirmation = page.getByRole("alertdialog", { name: "Revoke Windows Chrome?" });
    await confirmation.getByRole("button", { name: "Revoke key" }).click();

    await expect(confirmation).toBeHidden();
    await expect(page.getByRole("heading", { name: "No extension keys yet" })).toBeVisible();
    expect((await submitCapture(key)).status).toBe(401);
  });

  test("asks before revoking, and keeps the key when cancelled", async ({ page }) => {
    await createExtensionKey({ name: "Windows Chrome", key: "desktop-key", createdAt: "2026-12-10T09:30:00Z" });
    await createExtensionKey({ name: "Laptop", key: "laptop-key", createdAt: "2026-11-02T08:00:00Z" });
    await page.goto("/settings/extension-keys");

    await page.getByRole("row", { name: /Laptop/ }).getByRole("button", { name: "Revoke" }).click();
    const confirmation = page.getByRole("alertdialog", { name: "Revoke Laptop?" });
    await expect(confirmation).toContainText("stops working");
    await confirmation.getByRole("button", { name: "Cancel" }).click();

    await expect(confirmation).toBeHidden();
    await page.reload();
    await expect.poll(async () => (await tableData(keyTable(page))).map(({ Name }) => Name)).toEqual([
      "Windows Chrome",
      "Laptop",
    ]);
    expect((await submitCapture("laptop-key")).status).toBe(200);
  });
});

test.describe("on a phone", { tag: "@phone" }, () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("Extension keys on a phone", async ({ page }) => {
    await createExtensionKey({
      name: "Chrome on the work laptop",
      key: "work-key",
      createdAt: "2026-11-02T08:00:00Z",
      lastUsedAt: "2026-12-01T19:45:00Z",
    });
    await page.goto("/settings/extension-keys");

    const entry = page
      .getByRole("list", { name: "Extension keys" })
      .getByRole("listitem")
      .filter({ hasText: "Chrome on the work laptop" });
    await expect(entry).toBeVisible();
    await expect(entry).toContainText("Created2 Nov 2026, 09:00");
    await expect(entry).toContainText("Last used1 Dec 2026, 20:45");
    await expect(keyTable(page)).toBeHidden();
    await expectNoSidewaysScrolling(page);

    await entry.getByRole("button", { name: "Revoke" }).click();
    const confirmation = page.getByRole("alertdialog", { name: "Revoke Chrome on the work laptop?" });
    await confirmation.getByRole("button", { name: "Revoke key" }).click();

    await expect(confirmation).toBeHidden();
    await expect(page.getByRole("heading", { name: "No extension keys yet" })).toBeVisible();
    expect((await submitCapture("work-key")).status).toBe(401);
  });
});
