import fs from "node:fs";
import { expect, test } from "@playwright/test";
import {
  AGENT_ACCOUNT,
  OWNER_ACCOUNT,
  dashboardSection,
  queryOne,
  signInOrSkipForMfa,
} from "./helpers";
import { SEED_PREFIX, seedMessageThroughApi } from "./seed";

type SeededMessage = { id: string; name: string };

type MessageRow = {
  id: string;
  name: string;
  email: string;
  status: string;
  deleted_at: string | null;
};

const MESSAGES_HEADING = /پیام‌های مشتریان/;

test.describe("admin panel", () => {
  const seeded: SeededMessage[] = [];

  test.beforeAll(async ({ request }) => {
    for (let index = 1; index <= 12; index += 1) {
      seeded.push(await seedMessageThroughApi(request, index));
    }
    expect(seeded).toHaveLength(12);
  });

  test("unauthenticated /admin is redirected to /login and admin APIs are refused", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "ورود به پنل مدیریت" })).toBeVisible();

    const list = await page.request.get("/api/admin/messages");
    expect(list.status()).toBe(401);
    const remove = await page.request.delete(`/api/admin/messages/${seeded[0].id}`);
    expect(remove.status()).toBe(401);
    const exported = await page.request.get("/api/admin/export?type=messages");
    expect(exported.status()).toBe(401);

    const row = queryOne<MessageRow>("SELECT id, name, email, status, deleted_at FROM contact_messages WHERE id = ?", seeded[0].id);
    expect(row?.deleted_at).toBeNull();
  });

  test("owner searches, pages through and deletes messages", async ({ page }) => {
    await signInOrSkipForMfa(page, OWNER_ACCOUNT);
    const section = dashboardSection(page, MESSAGES_HEADING);
    await expect(section).toHaveCount(1);
    const items = section.locator("ul > li");
    const search = section.getByLabel("جستجو در پیام‌ها");

    // Server-side search narrows the 12 seeded messages to two pages of 10 + 2.
    await search.fill(SEED_PREFIX);
    await expect(section.getByText("از ۱۲")).toBeVisible();
    await expect(items).toHaveCount(10);
    await expect(section.getByRole("button", { name: "قبلی" })).toBeDisabled();
    await expect(section.getByRole("button", { name: "بعدی" })).toBeEnabled();
    for (const item of await items.all()) {
      await expect(item).toContainText(SEED_PREFIX);
    }

    await section.getByRole("button", { name: "بعدی" }).click();
    await expect(section.getByText("نمایش ۱۱ تا ۱۲ از ۱۲")).toBeVisible();
    await expect(items).toHaveCount(2);
    await expect(section.getByRole("button", { name: "بعدی" })).toBeDisabled();

    await section.getByRole("button", { name: "قبلی" }).click();
    await expect(section.getByText("نمایش ۱ تا ۱۰ از ۱۲")).toBeVisible();
    await expect(items).toHaveCount(10);

    // Search that matches nothing shows the empty state.
    await search.fill("no-such-message-xyz");
    await expect(section.getByText("پیامی با این جستجو پیدا نشد.")).toBeVisible();
    await expect(items).toHaveCount(0);

    // Delete one specific message as owner.
    const target = seeded[4];
    expect(target.name).toBe(`${SEED_PREFIX}-05`);
    await search.fill(target.name);
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(target.name);

    await section.getByRole("button", { name: `حذف پیام ${target.name}` }).click();
    await section.getByRole("button", { name: "حذف", exact: true }).click();
    await expect(page.getByText("پیام حذف شد.")).toBeVisible();
    await expect(section.getByText("پیامی با این جستجو پیدا نشد.")).toBeVisible();

    await expect
      .poll(() => {
        const row = queryOne<MessageRow>("SELECT id, name, email, status, deleted_at FROM contact_messages WHERE id = ?", target.id);
        return row ? `${row.status}|${row.name}|${row.email}|${row.deleted_at ? "deleted" : "live"}` : "missing";
      })
      .toBe("deleted|حذف‌شده||deleted");
  });

  test("agent account can read but cannot delete or export", async ({ page }) => {
    await signInOrSkipForMfa(page, AGENT_ACCOUNT);
    await expect(page.getByText(/هر تلاش هم در گزارش رویدادها ثبت می‌شود/)).toBeVisible();

    const section = dashboardSection(page, MESSAGES_HEADING);
    await expect(section).toHaveCount(1);
    const target = seeded[8];
    const items = section.locator("ul > li");
    await section.getByLabel("جستجو در پیام‌ها").fill(target.name);
    await expect(items).toHaveCount(1);

    let downloads = 0;
    page.on("download", () => {
      downloads += 1;
    });

    // Delete is refused in the UI with a toast, and nothing changes on the server.
    await section.getByRole("button", { name: `حذف پیام ${target.name}` }).click();
    await section.getByRole("button", { name: "حذف", exact: true }).click();
    await expect(
      page.getByText("این حساب فقط اجازهٔ مشاهده دارد؛ برای این کار با حساب مدیر اصلی وارد شوید.").first(),
    ).toBeVisible();
    await expect(items).toHaveCount(1);

    await section.getByRole("button", { name: "CSV" }).click();
    await expect(
      page.getByText("این حساب فقط اجازهٔ مشاهده دارد؛ برای این کار با حساب مدیر اصلی وارد شوید.").first(),
    ).toBeVisible();
    expect(downloads).toBe(0);

    const afterUi = queryOne<MessageRow>("SELECT id, name, email, status, deleted_at FROM contact_messages WHERE id = ?", target.id);
    expect(afterUi?.deleted_at).toBeNull();

    // The server enforces the same guard independently of the UI.
    const exportMessages = await page.request.get("/api/admin/export?type=messages");
    expect(exportMessages.status()).toBe(403);
    const exportReservations = await page.request.get("/api/admin/export?type=reservations");
    expect(exportReservations.status()).toBe(403);
    const deleteMessage = await page.request.delete(`/api/admin/messages/${target.id}`);
    expect(deleteMessage.status()).toBe(403);
    expect(((await deleteMessage.json()) as { error: { code: string } }).error.code).toBe("forbidden_role");

    const stillThere = queryOne<MessageRow>("SELECT id, name, email, status, deleted_at FROM contact_messages WHERE id = ?", target.id);
    expect(stillThere?.deleted_at).toBeNull();
    expect(stillThere?.name).toBe(target.name);
  });

  test("owner exports messages as a CSV download", async ({ page }) => {
    await signInOrSkipForMfa(page, OWNER_ACCOUNT);
    const section = dashboardSection(page, MESSAGES_HEADING);
    await expect(section).toHaveCount(1);
    await expect(section.getByRole("button", { name: "CSV" })).toBeEnabled();

    // Server response carries attachment headers.
    const api = await page.request.get("/api/admin/export?type=messages");
    expect(api.status()).toBe(200);
    expect(api.headers()["content-type"]).toContain("text/csv");
    expect(api.headers()["content-disposition"]).toMatch(/attachment; filename="luxe-messages-\d{4}-\d{2}-\d{2}\.csv"/);

    const downloadPromise = page.waitForEvent("download");
    await section.getByRole("button", { name: "CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("luxe-messages.csv");
    const filePath = await download.path();
    const csv = fs.readFileSync(filePath, "utf8");

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const header = ["کد", "نام", "ایمیل", "تلفن", "موضوع", "متن", "وضعیت", "تاریخ ثبت"]
      .map((column) => `"${column}"`)
      .join(",");
    expect(csv).toContain(header);
    expect(csv).toContain(`${SEED_PREFIX}-12`);
    // The soft-deleted message from the owner flow is not part of the export.
    expect(csv).not.toContain(seeded[4].id);
  });
});
