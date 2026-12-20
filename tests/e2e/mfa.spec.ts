import { expect, request as playwrightRequest, test } from "@playwright/test";
import { generateTotp } from "../../src/lib/mfa";
import { MFA_ACCOUNT, RECOVERY_CODE_PATTERN, queryOne } from "./helpers";

type MfaRow = {
  mfa_enabled: number;
  totp_secret_enc: string | null;
  totp_last_used_step: number | null;
};

test.describe("admin MFA", () => {
  test("enrolling TOTP revokes all sessions, then enforces the second step and recovery-code rotation", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const account = MFA_ACCOUNT;
    const readMfaRow = () =>
      queryOne<MfaRow>(
        "SELECT mfa_enabled, totp_secret_enc, totp_last_used_step FROM admin_users WHERE email = ?",
        account.email,
      );

    // First sign-in is password-only: the shared suite runs with
    // MFA_ENFORCEMENT=optional and this dedicated account has no MFA yet.
    await page.goto("/login");
    await page.getByLabel("شماره تلفن یا ایمیل").fill(account.email);
    await page.getByLabel("رمز عبور", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "ورود", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "داشبورد لوکس موتورز" })).toBeVisible();

    const security = page.locator('section[aria-label="امنیت ورود"]');
    await expect(security.getByRole("heading", { name: "ورود دومرحله‌ای" })).toBeVisible();
    await expect(security.getByText("ورود دومرحله‌ای هنوز فعال نشده است.")).toBeVisible();

    await security.getByRole("button", { name: "فعال‌سازی ورود دومرحله‌ای" }).click();
    await security.locator("#mfa-enroll-password").fill(account.password);
    await security.getByRole("button", { name: "ادامه", exact: true }).click();

    const secretCode = security.locator("code").first();
    await expect(secretCode).toBeVisible();
    const secret = (await secretCode.innerText()).trim();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);

    // Confirm enrolment with the current code from a real TOTP generator.
    await security.locator("#mfa-enroll-code").fill(generateTotp(secret));
    const preConfirmCookie = (await context.cookies()).find((cookie) => cookie.name === "luxe_admin")?.value;
    expect(preConfirmCookie).toBeTruthy();
    await security.getByRole("button", { name: "تأیید و فعال‌سازی" }).click();

    // Confirmation revokes every session including the current one and clears
    // luxe_admin, while still showing the recovery codes once with a relogin CTA.
    await expect(security.getByText("کدهای بازیابی — این کدها فقط یک بار نمایش داده می‌شوند.")).toBeVisible();
    await expect(security.locator("div.grid code")).toHaveCount(10);
    await expect(security.getByText("فعال", { exact: true })).toBeVisible();
    await expect(security.getByText(/همهٔ نشست‌های قبلی این حساب باطل شد/)).toBeVisible();
    const initialCodes = (await security.locator("div.grid code").allInnerTexts()).map((item) => item.trim());
    for (const item of initialCodes) expect(item).toMatch(RECOVERY_CODE_PATTERN);
    expect(new Set(initialCodes).size).toBe(10);

    expect((await context.cookies()).some((cookie) => cookie.name === "luxe_admin")).toBe(false);
    const staleSession = await playwrightRequest.newContext({
      baseURL: new URL(page.url()).origin,
      extraHTTPHeaders: { cookie: `luxe_admin=${preConfirmCookie}` },
    });
    try {
      const staleResponse = await staleSession.get("/api/admin/mfa");
      expect(staleResponse.status()).toBe(401);
    } finally {
      await staleSession.dispose();
    }

    const reloginButton = security.getByRole("button", { name: "ذخیره کردم؛ ورود مجدد" });
    await expect(reloginButton).toBeVisible();
    await reloginButton.click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "ورود به پنل مدیریت" })).toBeVisible();

    const enrolled = readMfaRow();
    expect(enrolled?.mfa_enabled).toBe(1);
    expect(enrolled?.totp_secret_enc).toMatch(/^v1\./);
    expect(enrolled?.totp_last_used_step).not.toBeNull();
    const enrolmentStep = enrolled!.totp_last_used_step!;

    // The password alone no longer reaches the dashboard or creates a session.
    await page.getByLabel("شماره تلفن یا ایمیل").fill(account.email);
    await page.getByLabel("رمز عبور", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "ورود", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "تأیید دومرحله‌ای" })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(account.email, { exact: true })).toBeVisible();

    expect((await context.cookies()).some((cookie) => cookie.name === "luxe_admin")).toBe(false);
    const beforeSecondFactor = await page.request.get("/api/auth/session");
    expect(((await beforeSecondFactor.json()) as { authenticated: boolean }).authenticated).toBe(false);

    // A wrong code is rejected and still leaves no session behind.
    await page.locator("#mfa-code").fill("000001");
    await page.getByRole("button", { name: "تأیید و ورود" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "کد تأیید یا کد بازیابی اشتباه است." }),
    ).toBeVisible();
    expect((await context.cookies()).some((cookie) => cookie.name === "luxe_admin")).toBe(false);

    // Recovery-code mode accepts the new 16-symbol format (32-char input cap).
    await page.getByRole("button", { name: "کد برنامه در دسترس نیست؟ ورود با کد بازیابی" }).click();
    const codeInput = page.locator("#mfa-code");
    await expect(codeInput).toHaveAttribute("placeholder", "XXXX-XXXX-XXXX-XXXX");
    await expect(codeInput).toHaveAttribute("maxlength", "32");
    await expect(codeInput).toHaveAttribute("inputmode", "text");
    await expect(page.getByLabel("کد بازیابی")).toBeVisible();
    await page.getByRole("button", { name: "ورود با کد تأیید برنامهٔ احراز هویت" }).click();
    await expect(codeInput).toHaveAttribute("placeholder", "••••••");

    // A code for a step after the one spent at enrolment completes the login.
    await codeInput.fill(generateTotp(secret, Date.now() + 30_000));
    await page.getByRole("button", { name: "تأیید و ورود" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "داشبورد لوکس موتورز" })).toBeVisible();

    const adminSecurity = page.locator('section[aria-label="امنیت ورود"]');
    await expect(adminSecurity.getByText("فعال", { exact: true })).toBeVisible();
    await expect(adminSecurity.getByText("کدهای بازیابی باقی‌مانده:")).toContainText("۱۰");

    const session = await page.request.get("/api/auth/session");
    const sessionBody = (await session.json()) as {
      authenticated: boolean;
      user?: { email?: string };
    };
    expect(sessionBody.authenticated).toBe(true);
    expect(sessionBody.user?.email).toBe(account.email);

    const afterLogin = readMfaRow();
    expect(afterLogin?.totp_last_used_step).toBeGreaterThan(enrolmentStep);

    // Regenerating recovery codes requires both the current password and a
    // current TOTP code; the verified step is spent atomically.
    await adminSecurity.getByRole("button", { name: "تولید مجدد کدهای بازیابی" }).click();
    const regenForm = adminSecurity.locator("form");
    await regenForm.locator("#mfa-regen-password").fill(account.password);
    await regenForm.getByRole("button", { name: "تأیید و تولید کدها" }).click();
    await expect(
      adminSecurity.getByRole("alert").filter({ hasText: "کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید." }),
    ).toBeVisible();

    // Wait until the next 30-second boundary so the next TOTP step is inside
    // the server's ±1 window after the step spent by the login above.
    const lastUsedStep = afterLogin!.totp_last_used_step!;
    const waitMs = Math.max(0, lastUsedStep * 30_000 + 500 - Date.now());
    if (waitMs > 0) await page.waitForTimeout(waitMs);
    const regenCode = generateTotp(secret, Date.now() + 30_000);
    await regenForm.locator("#mfa-regen-code").fill(regenCode);
    await regenForm.getByRole("button", { name: "تأیید و تولید کدها" }).click();

    await expect(adminSecurity.getByText("کدهای بازیابی — این کدها فقط یک بار نمایش داده می‌شوند.")).toBeVisible();
    await expect(adminSecurity.locator("div.grid code")).toHaveCount(10);
    const regeneratedCodes = (await adminSecurity.locator("div.grid code").allInnerTexts()).map((item) =>
      item.trim(),
    );
    for (const item of regeneratedCodes) expect(item).toMatch(RECOVERY_CODE_PATTERN);
    expect(new Set(regeneratedCodes).size).toBe(10);
    expect(regeneratedCodes.some((item) => initialCodes.includes(item))).toBe(false);

    // Reusing the same TOTP code for another regeneration is rejected.
    await adminSecurity.getByRole("button", { name: "بستن", exact: true }).click();
    await adminSecurity.getByRole("button", { name: "تولید مجدد کدهای بازیابی" }).click();
    await adminSecurity.locator("#mfa-regen-password").fill(account.password);
    await adminSecurity.locator("#mfa-regen-code").fill(regenCode);
    await adminSecurity.getByRole("button", { name: "تأیید و تولید کدها" }).click();
    await expect(
      adminSecurity
        .getByRole("alert")
        .filter({ hasText: "کد ۶ رقمی برنامهٔ احراز هویت درست نیست یا قبلاً استفاده شده است." }),
    ).toBeVisible();

    // A freshly regenerated recovery code signs in and is consumed (9 left).
    await adminSecurity.getByRole("button", { name: "لغو", exact: true }).click();
    await page.getByRole("button", { name: "خروج", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "ورود به پنل مدیریت" })).toBeVisible();

    await page.getByLabel("شماره تلفن یا ایمیل").fill(account.email);
    await page.getByLabel("رمز عبور", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "ورود", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "تأیید دومرحله‌ای" })).toBeVisible();
    await page.getByRole("button", { name: "کد برنامه در دسترس نیست؟ ورود با کد بازیابی" }).click();
    await page.locator("#mfa-code").fill(regeneratedCodes[0]);
    await page.getByRole("button", { name: "تأیید و ورود" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "داشبورد لوکس موتورز" })).toBeVisible();
    await expect(
      page.locator('section[aria-label="امنیت ورود"]').getByText("کدهای بازیابی باقی‌مانده:"),
    ).toContainText("۹");
  });
});
