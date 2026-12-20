import { expect, test } from "@playwright/test";
import { SALES_EMAIL, collectPageErrors, priceFa, queryAll, queryOne } from "./helpers";

const SEED_SLUGS = ["bmw-m4", "ferrari-488", "mercedes-amg-gt"];

type ContactRow = {
  id: string;
  name: string;
  email: string;
  status: string;
  verified_at: string | null;
  verify_token_hash: string | null;
  verification_required: number;
};

type OutboxRow = {
  id: string;
  kind: string;
  to_email: string;
  subject: string;
  body_text: string;
  related_id: string | null;
  status: string;
};

test.describe("public site", () => {
  test("home renders Persian RTL with no console errors", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("body")).toHaveCSS("direction", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "ناوبری اصلی" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("/cars lists the server inventory and filters/searches it", async ({ page, request }) => {
    const api = await request.get("/api/cars?limit=200");
    expect(api.ok()).toBe(true);
    const payload = (await api.json()) as { items: Array<{ slug: string; name: string }> };
    expect(payload.items.map((car) => car.slug).sort()).toEqual([...SEED_SLUGS].sort());

    await page.goto("/cars");
    const cards = page.locator("main article");
    await expect(cards).toHaveCount(3);
    for (const name of ["BMW M4 Competition", "Ferrari 488 GTB", "Mercedes-AMG GT 63"]) {
      await expect(page.getByRole("heading", { level: 3, name })).toBeVisible();
    }
    await expect(page.getByRole("status")).toContainText("خودرو یافت شد");

    // Search by Persian brand name.
    await page.locator("#filter-search").fill("فراری");
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 3, name: "Ferrari 488 GTB" })).toBeVisible();
    await expect(page).toHaveURL(/[?&]search=/);

    // Brand filter combined with a body type that does not exist for it: empty state.
    await page.locator("#filter-search").fill("");
    await page.locator("#filter-brand").selectOption("ferrari");
    await expect(cards).toHaveCount(1);
    await page.locator("#filter-type").selectOption("sedan");
    await expect(cards).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "خودرویی با این فیلترها پیدا نشد" })).toBeVisible();

    await page.getByRole("button", { name: "بازنشانی فیلترها" }).first().click();
    await expect(cards).toHaveCount(3);
    await expect(page).toHaveURL(/\/cars$/);

    // Empty search result.
    await page.locator("#filter-search").fill("no-such-model-xyz");
    await expect(cards).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "خودرویی با این فیلترها پیدا نشد" })).toBeVisible();
  });

  test("car detail page renders the server car, and unknown slugs return 404", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto("/cars/ferrari-488");
    await expect(page.getByRole("heading", { level: 1, name: "Ferrari 488 GTB" })).toBeVisible();
    // 220,000 with a 10% discount is 198,000 on the server.
    await expect(page.getByText(priceFa(198000)).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "مشخصات فنی" })).toBeVisible();
    await expect(page.getByRole("button", { name: /رزرو فوری \(ودیعه/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "رزرو تست درایو" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);

    const missing = await page.goto("/cars/no-such-car-slug");
    expect(missing?.status()).toBe(404);
  });

  test("contact form shows validation errors and sends nothing", async ({ page, request }) => {
    const contactPosts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url().includes("/api/contact")) contactPosts.push(req.url());
    });
    await page.goto("/contact");
    await page.getByRole("button", { name: "ارسال پیام" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "نام و نام خانوادگی را کامل وارد کنید." })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "ایمیل معتبر وارد کنید." })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "پیام باید حداقل ۱۰ کاراکتر باشد." })).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "برای ارسال پیام باید با سیاست حریم خصوصی موافقت کنید." }),
    ).toBeVisible();
    expect(contactPosts).toEqual([]);

    // The server is authoritative: the same invalid payload is refused with 422.
    const forged = await request.post("/api/contact", {
      data: { name: "a", email: "not-an-email", phone: "", message: "short", consent: false },
    });
    expect(forged.status()).toBe(422);
    const body = (await forged.json()) as { error: { code: string; fields: Array<{ field: string }> } };
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.fields.map((field) => field.field)).toEqual(
      expect.arrayContaining(["name", "email", "message", "consent"]),
    );
  });

  test("contact submission goes through double opt-in captured in the local outbox", async ({ page }) => {
    const email = `e2e.visitor.${Date.now()}@luxe-motors.test`;
    const name = "E2E Contact Visitor";
    const errors = collectPageErrors(page);

    await page.goto("/contact");
    await page.locator("#name").fill(name);
    await page.locator("#email").fill(email);
    await page.locator("#phone").fill("09121234567");
    await page.locator("#message").fill("سلام، برای هماهنگی بازدید از نمایشگاه پیام می‌دهم.");
    await page.locator("#consent").check();

    // The server's time-trap accepts the form only after 3 seconds of fill time.
    await page.waitForTimeout(3_200);
    await page.getByRole("button", { name: "ارسال پیام" }).click();

    await expect(page.getByRole("heading", { level: 2, name: "یک قدم مانده" })).toBeVisible();
    expect(errors).toEqual([]);

    const message = queryOne<ContactRow>(
      "SELECT id, name, email, status, verified_at, verify_token_hash, verification_required FROM contact_messages WHERE email = ?",
      email,
    );
    expect(message, "contact message row should be stored").toBeTruthy();
    expect(message?.verification_required).toBe(1);
    expect(message?.verified_at).toBeNull();
    expect(message?.verify_token_hash).not.toBeNull();

    // The double opt-in mail is read from email_outbox, never from a real mailbox.
    let verifyMail: OutboxRow | undefined;
    await expect
      .poll(
        () => {
          verifyMail = queryOne<OutboxRow>(
            "SELECT id, kind, to_email, subject, body_text, related_id, status FROM email_outbox WHERE kind = 'contact_verify' AND related_id = ?",
            message!.id,
          );
          return Boolean(verifyMail);
        },
        { message: "verification mail should be queued in email_outbox" },
      )
      .toBe(true);

    expect(verifyMail?.to_email).toBe(email);
    const link = verifyMail?.body_text.match(/https?:\/\/\S+\/api\/contact\/verify\?token=[A-Za-z0-9_%-]+/)?.[0];
    expect(link, `verify link missing in mail: ${verifyMail?.body_text}`).toBeTruthy();
    // The link points at the throwaway local server, not a production host.
    expect(new URL(link!).origin).toBe(new URL(page.url()).origin);

    // The local SMTP capture stub accepted the mail, so the outbox marks it sent.
    await expect
      .poll(
        () =>
          queryOne<{ status: string }>("SELECT status FROM email_outbox WHERE id = ?", verifyMail!.id)?.status,
        { message: "SMTP capture stub should accept the verification mail" },
      )
      .toBe("sent");

    // Clicking the link confirms the address and forwards a notification to sales.
    await page.goto(link!);
    await expect(page).toHaveURL(/\/contact\?verified=1$/);
    await expect(page.getByText("ایمیل شما تأیید شد و پیام برای کارشناسان ما ارسال شد.")).toBeVisible();

    const verified = queryOne<ContactRow>(
      "SELECT id, name, email, status, verified_at, verify_token_hash, verification_required FROM contact_messages WHERE id = ?",
      message!.id,
    );
    expect(verified?.verified_at).not.toBeNull();
    expect(verified?.verify_token_hash).toBeNull();

    const notify = queryAll<OutboxRow>(
      "SELECT id, kind, to_email, subject, body_text, related_id, status FROM email_outbox WHERE kind = 'contact_notify' AND related_id = ?",
      message!.id,
    );
    expect(notify).toHaveLength(1);
    expect(notify[0].to_email).toBe(SALES_EMAIL);
    expect(notify[0].body_text).toContain(name);
  });
});
