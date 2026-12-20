import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, request as playwrightRequest, test } from "@playwright/test";
import { generateTotp } from "../../src/lib/mfa";
import { AGENT, OWNER } from "./accounts.mjs";
import { RECOVERY_CODE_PATTERN, type E2eAccount } from "./helpers";
import { resolveSafeTempRoot } from "./temp-guard.cjs";

const root = process.cwd();
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function seedAdmin(env: NodeJS.ProcessEnv, account: E2eAccount): void {
  const result = spawnSync(
    process.execPath,
    ["scripts/create-admin.mjs", "--email", account.email, "--password", account.password],
    { cwd: root, env, encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(`create-admin failed for ${account.email}: ${result.stderr || result.stdout}`);
  }
}

/** Runs the real CLI enrolment, answering its 6-digit prompt from stdout's secret. */
function enrollViaCli(
  env: NodeJS.ProcessEnv,
  email: string,
): Promise<{ secret: string; recoveryCodes: string[] }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/enroll-mfa.mjs", "--email", email],
      { cwd: root, env, stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    let answered = false;
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`enroll-mfa CLI timed out: ${stderr.slice(-500)}`));
    }, 45_000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
      const match = stdout.match(/Secret \(manual\):\s*([A-Z2-7]{32})/);
      if (match && !answered) {
        answered = true;
        child.stdin.write(`${generateTotp(match[1])}\n`);
        child.stdin.end();
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`enroll-mfa CLI exited with ${code}: ${stderr.slice(-1000)}`));
        return;
      }
      const secret = stdout.match(/Secret \(manual\):\s*([A-Z2-7]{32})/)?.[1];
      if (!secret) {
        reject(new Error("enroll-mfa CLI did not print the TOTP secret"));
        return;
      }
      const recoveryCodes = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => RECOVERY_CODE_PATTERN.test(line));
      resolve({ secret, recoveryCodes });
    });
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isStopped(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

async function waitForHttp(url: string, child: ChildProcess, readLog: () => string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (isStopped(child)) {
      throw new Error(`required-mode server exited early (${child.exitCode}):\n${readLog().slice(-2000)}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await wait(250);
  }
  throw new Error(`required-mode server did not become ready:\n${readLog().slice(-2000)}`);
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (isStopped(child)) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill();
  });
  if (!isStopped(child)) {
    child.kill();
    await wait(500);
  }
}

async function removeDir(dir: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      await wait(200);
    }
  }
}

test.describe("MFA required mode", () => {
  test("refuses password-only logins until CLI enrolment, then enforces two-step login", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);

    // Own temp database/port/temp dir; validated by the same L-2 guard before
    // anything is written or removed.
    const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-motors-e2e-required-"));
    const dbPath = path.join(runDir, "required.db");
    resolveSafeTempRoot(dbPath, { repoRoot: root });
    fs.mkdirSync(path.join(runDir, "uploads"), { recursive: true });
    fs.mkdirSync(path.join(runDir, "backups"), { recursive: true });

    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_DIST_DIR: process.env.E2E_DIST_DIR ?? ".next-e2e",
      DATABASE_PATH: dbPath,
      UPLOAD_DIR: path.join(runDir, "uploads"),
      BACKUP_DIR: path.join(runDir, "backups"),
      IP_HASH_SALT: crypto.randomBytes(32).toString("hex"),
      RATE_LIMIT_SALT: crypto.randomBytes(32).toString("hex"),
      MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
      MFA_ENFORCEMENT: "required",
      COOKIE_SECURE: "0",
      TRUST_PROXY_HOPS: "0",
      PUBLIC_BASE_URL: baseUrl,
      SMTP_HOST: "",
    };
    for (const key of ["SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_SECURE"]) delete env[key];

    seedAdmin(env, OWNER);
    seedAdmin(env, AGENT);
    const seedDb = new DatabaseSync(dbPath);
    try {
      seedDb.prepare("UPDATE admin_users SET role = 'agent' WHERE email = ?").run(AGENT.email);
    } finally {
      seedDb.close();
    }

    let log = "";
    const server = spawn(process.execPath, [nextBin, "start", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    server.stdout?.on("data", (chunk: Buffer) => {
      log += chunk.toString();
    });
    server.stderr?.on("data", (chunk: Buffer) => {
      log += chunk.toString();
    });

    try {
      await waitForHttp(`${baseUrl}/login`, server, () => log);

      // 1) Password-only logins for owner and agent are refused with 403 and
      // grant neither cookie nor admin API access.
      const api = await playwrightRequest.newContext({ baseURL: baseUrl });
      try {
        for (const account of [OWNER, AGENT]) {
          const login = await api.post("/api/auth/login", {
            data: { email: account.email, password: account.password },
          });
          const body = (await login.json()) as { error?: { code?: string } };
          expect(login.status(), JSON.stringify(body)).toBe(403);
          expect(body.error?.code).toBe("mfa_enrollment_required");
          const cookieHeader = login.headers()["set-cookie"] ?? "";
          expect(cookieHeader).not.toContain("luxe_admin=");
          expect(cookieHeader).not.toContain("luxe_mfa=");
          const state = await api.storageState();
          expect(state.cookies.some((cookie) => cookie.name === "luxe_admin" || cookie.name === "luxe_mfa")).toBe(false);

          const messages = await api.get("/api/admin/messages");
          expect(messages.status()).toBe(401);
          const session = await api.get("/api/auth/session");
          expect(((await session.json()) as { authenticated: boolean }).authenticated).toBe(false);
        }
      } finally {
        await api.dispose();
      }

      // Same refusal through the real login UI, with a Persian error message.
      await page.goto(`${baseUrl}/login`);
      await page.getByLabel("شماره تلفن یا ایمیل").fill(OWNER.email);
      await page.getByLabel("رمز عبور", { exact: true }).fill(OWNER.password);
      const refusedResponse = page.waitForResponse(
        (response) => response.url() === `${baseUrl}/api/auth/login` && response.request().method() === "POST",
      );
      await page.getByRole("button", { name: "ورود", exact: true }).click();
      const refused = await refusedResponse;
      expect(refused.status()).toBe(403);
      expect(((await refused.json()) as { error?: { code?: string } }).error?.code).toBe("mfa_enrollment_required");
      await expect(
        page.getByRole("alert").filter({ hasText: "ورود دومرحله‌ای برای این حساب اجباری است" }),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
      expect((await context.cookies()).some((cookie) => cookie.name === "luxe_admin")).toBe(false);
      expect((await page.request.get(`${baseUrl}/api/admin/messages`)).status()).toBe(401);

      // 2) Enrol the owner with the real CLI. It prints 10 new-format recovery
      // codes once and enables TOTP; the unenrolled agent stays locked out.
      const { secret, recoveryCodes } = await enrollViaCli(env, OWNER.email);
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(recoveryCodes).toHaveLength(10);
      for (const code of recoveryCodes) expect(code).toMatch(RECOVERY_CODE_PATTERN);

      const apiAfterEnrol = await playwrightRequest.newContext({ baseURL: baseUrl });
      try {
        const agentLogin = await apiAfterEnrol.post("/api/auth/login", {
          data: { email: AGENT.email, password: AGENT.password },
        });
        expect(agentLogin.status()).toBe(403);
        expect(((await agentLogin.json()) as { error?: { code?: string } }).error?.code).toBe("mfa_enrollment_required");

        const ownerPasswordStep = await apiAfterEnrol.post("/api/auth/login", {
          data: { email: OWNER.email, password: OWNER.password },
        });
        expect(ownerPasswordStep.status()).toBe(200);
        const stepBody = (await ownerPasswordStep.json()) as { ok: boolean; mfaRequired?: boolean };
        expect(stepBody.ok).toBe(true);
        expect(stepBody.mfaRequired).toBe(true);
        const stepCookie = ownerPasswordStep.headers()["set-cookie"] ?? "";
        expect(stepCookie).toContain("luxe_mfa=");
        expect(stepCookie).not.toContain("luxe_admin=");
        expect((await apiAfterEnrol.get("/api/admin/messages")).status()).toBe(401);
      } finally {
        await apiAfterEnrol.dispose();
      }

      // 3) Full two-step browser login: password → TOTP → /admin + admin API.
      await page.goto(`${baseUrl}/login`);
      await page.getByLabel("شماره تلفن یا ایمیل").fill(OWNER.email);
      await page.getByLabel("رمز عبور", { exact: true }).fill(OWNER.password);
      await page.getByRole("button", { name: "ورود", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: "تأیید دومرحله‌ای" })).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
      expect((await context.cookies()).some((cookie) => cookie.name === "luxe_admin")).toBe(false);
      expect((await page.request.get(`${baseUrl}/api/admin/messages`)).status()).toBe(401);

      // CLI enrolment spent the current step; the next step completes login.
      await page.locator("#mfa-code").fill(generateTotp(secret, Date.now() + 30_000));
      await page.getByRole("button", { name: "تأیید و ورود" }).click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByRole("heading", { level: 1, name: "داشبورد لوکس موتورز" })).toBeVisible();
      expect((await context.cookies()).some((cookie) => cookie.name === "luxe_admin")).toBe(true);
      expect((await page.request.get(`${baseUrl}/api/admin/messages`)).status()).toBe(200);

      // 4) A CLI-issued recovery code also completes login and is consumed.
      await page.getByRole("button", { name: "خروج", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: "ورود به پنل مدیریت" })).toBeVisible();
      await page.getByLabel("شماره تلفن یا ایمیل").fill(OWNER.email);
      await page.getByLabel("رمز عبور", { exact: true }).fill(OWNER.password);
      await page.getByRole("button", { name: "ورود", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: "تأیید دومرحله‌ای" })).toBeVisible();
      await page.getByRole("button", { name: "کد برنامه در دسترس نیست؟ ورود با کد بازیابی" }).click();
      await expect(page.locator("#mfa-code")).toHaveAttribute("maxlength", "32");
      await page.locator("#mfa-code").fill(recoveryCodes[0]);
      await page.getByRole("button", { name: "تأیید و ورود" }).click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByRole("heading", { level: 1, name: "داشبورد لوکس موتورز" })).toBeVisible();
      await expect(
        page.locator('section[aria-label="امنیت ورود"]').getByText("کدهای بازیابی باقی‌مانده:"),
      ).toContainText("۹");
    } finally {
      await stopChild(server);
      await removeDir(runDir);
    }
  });
});
