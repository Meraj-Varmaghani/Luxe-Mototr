import { expect, test, type Page } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { AGENT, MFA_ADMIN, OWNER } from "./accounts.mjs";

export type E2eAccount = { email: string; password: string };
export const OWNER_ACCOUNT: E2eAccount = OWNER;
export const AGENT_ACCOUNT: E2eAccount = AGENT;
export const MFA_ACCOUNT: E2eAccount = MFA_ADMIN;

/** Local SMTP stub address configured by tests/e2e/launch.mjs for this run. */
export const SALES_EMAIL = "sales@luxe-motors.test";

/** 16-symbol (80-bit) recovery code format, grouped as XXXX-XXXX-XXXX-XXXX. */
export const RECOVERY_CODE_PATTERN =
  /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}(?:-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}){3}$/;

const DB_PATH = process.env.E2E_DB_PATH ?? "";

function withDb<T>(run: (db: DatabaseSync) => T): T {
  if (!DB_PATH) throw new Error("E2E_DB_PATH is not set; run the suite through playwright.config.ts");
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  try {
    return run(db);
  } finally {
    db.close();
  }
}

export function queryOne<T>(sql: string, ...params: Array<string | number | null>): T | undefined {
  return withDb((db) => db.prepare(sql).get(...params) as T | undefined);
}

export function queryAll<T>(sql: string, ...params: Array<string | number | null>): T[] {
  return withDb((db) => db.prepare(sql).all(...params) as T[]);
}

/** Persian formatted price exactly as the UI renders it (e.g. ۱۹۸٬۰۰۰ دلار). */
export function priceFa(value: number): string {
  return `${value.toLocaleString("fa-IR")} دلار`;
}

/** Collects browser console errors and uncaught page errors for the current page. */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

const MFA_INPUT =
  'input[autocomplete="one-time-code"], input[name="code"], input[name="otp"], input[name="totp"]';

/**
 * Signs in through the real login form. MFA-tolerant: if the auth flow asks
 * for a second factor, it reports that instead of failing on a missing /admin
 * redirect, so suites can skip with a clear reason until the MFA helper exists.
 */
export async function loginThroughUi(page: Page, account: E2eAccount): Promise<{ mfaRequired: boolean }> {
  await page.goto("/login");
  await page.getByLabel("شماره تلفن یا ایمیل").fill(account.email);
  await page.getByLabel("رمز عبور", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "ورود", exact: true }).click();

  const outcome = await Promise.race([
    page.waitForURL("**/admin", { timeout: 15_000 }).then(() => "admin" as const),
    page
      .locator(MFA_INPUT)
      .first()
      .waitFor({ state: "visible", timeout: 15_000 })
      .then(() => "mfa" as const),
  ]).catch(() => "timeout" as const);

  if (outcome === "mfa") return { mfaRequired: true };
  if (outcome === "timeout") {
    const alerts = await page.getByRole("alert").allTextContents().catch(() => []);
    throw new Error(`login did not reach /admin${alerts.length ? `: ${alerts.join(" | ")}` : ""}`);
  }
  await expect(page.getByRole("heading", { name: "داشبورد لوکس موتورز", level: 1 })).toBeVisible();
  return { mfaRequired: false };
}

/** Signs in or skips the test with an explicit reason when MFA blocks the helper. */
export async function signInOrSkipForMfa(page: Page, account: E2eAccount): Promise<void> {
  const result = await loginThroughUi(page, account);
  if (result.mfaRequired) {
    test.skip(true, "MFA second step is active; extend tests/e2e/helpers.ts with the TOTP enrolment fixture.");
  }
}

/** The dashboard section that contains the given heading. */
export function dashboardSection(page: Page, heading: string | RegExp) {
  return page.locator("section").filter({ has: page.getByRole("heading", { name: heading }) });
}
