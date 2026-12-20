/**
 * Playwright webServer entry point for the E2E suite.
 *
 * Every run gets its own throwaway SQLite database, upload folder and backup
 * folder inside E2E_DB_PATH's temp directory (never data/, uploads/ or
 * backups/), seeded owner and agent accounts, a local SMTP capture stub and a
 * production build served on 127.0.0.1:E2E_PORT.
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { AGENT, MAIL_FROM, MFA_ADMIN, OWNER, SALES_EMAIL, SMTP_HOST } from "./accounts.mjs";
import { startSmtpSink } from "./smtp-sink.mjs";
import { resolveSafeTempRoot, sweepStaleTempRoots } from "./temp-guard.cjs";

function fail(message) {
  console.error(`[e2e] ${message}`);
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const port = Number(process.env.E2E_PORT ?? 3311);
const dbPath = process.env.E2E_DB_PATH;
if (!dbPath) {
  fail("E2E_DB_PATH is required (set by playwright.config.ts).");
}

// Safety belt: this script wipes tempRoot before every run. Only ever allow a
// dedicated, per-run mkdtemp directory strictly under the OS temp folder and
// outside the repo. Validation happens before any fs.rmSync call.
let tempRoot;
try {
  tempRoot = resolveSafeTempRoot(dbPath, { repoRoot: root });
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
const distDir = process.env.E2E_DIST_DIR ?? ".next-e2e";

function assertPortFree(name, value) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", () =>
      reject(new Error(`[e2e] port ${value} (${name}) is already in use; set E2E_PORT to a free port.`)),
    );
    probe.listen(value, "127.0.0.1", () => probe.close(() => resolve()));
  });
}

function seedAdmin(account, env) {
  const result = spawnSync(
    process.execPath,
    ["scripts/create-admin.mjs", "--email", account.email, "--password", account.password],
    { cwd: root, stdio: "inherit", env },
  );
  if (result.status !== 0) fail(`could not seed admin ${account.email}`);
}

async function main() {
  await assertPortFree("E2E_PORT", port);

  // Fresh per-run state (tempRoot was validated above). Folders left by
  // earlier runs are removed first: Playwright stops the webServer after
  // global teardown, so on Windows the previous run's SQLite/WAL files were
  // still locked when it ended.
  const swept = sweepStaleTempRoots({ tmpDir: os.tmpdir(), repoRoot: root, keep: tempRoot });
  if (swept > 0) console.log(`[e2e] removed ${swept} leftover temp folder(s) from earlier runs`);
  fs.rmSync(tempRoot, { recursive: true, force: true });
  fs.mkdirSync(tempRoot, { recursive: true });
  const uploads = path.join(tempRoot, "uploads");
  const backups = path.join(tempRoot, "backups");
  fs.mkdirSync(uploads, { recursive: true });
  fs.mkdirSync(backups, { recursive: true });

  const sink = await startSmtpSink();
  const baseEnv = { ...process.env };
  delete baseEnv.NODE_ENV;

  const env = {
    ...baseEnv,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_DIST_DIR: distDir,
    DATABASE_PATH: dbPath,
    UPLOAD_DIR: uploads,
    BACKUP_DIR: backups,
    IP_HASH_SALT: crypto.randomBytes(32).toString("hex"),
    RATE_LIMIT_SALT: crypto.randomBytes(32).toString("hex"),
    MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
    // The shared suite logs into password-only fixture accounts; the dedicated
    // required-mode spec boots its own server with MFA_ENFORCEMENT=required.
    MFA_ENFORCEMENT: "optional",
    COOKIE_SECURE: "0",
    TRUST_PROXY_HOPS: "0",
    PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
    SMTP_HOST,
    SMTP_PORT: String(sink.port),
    SMTP_SECURE: "0",
    MAIL_FROM,
    SALES_EMAIL,
  };

  seedAdmin(OWNER, env);
  seedAdmin(AGENT, env);
  seedAdmin(MFA_ADMIN, env);
  const db = new DatabaseSync(dbPath);
  db.prepare("UPDATE admin_users SET role = 'agent' WHERE email = ?").run(AGENT.email);
  const roles = db.prepare("SELECT role, COUNT(*) AS total FROM admin_users GROUP BY role").all();
  db.close();
  console.log(`[e2e] seeded admins: ${roles.map((row) => `${row.role}=${row.total}`).join(", ")}`);

  if (process.env.E2E_SKIP_BUILD !== "1") {
    console.log("[e2e] building production bundle…");
    const build = spawnSync(process.execPath, [nextBin, "build"], {
      cwd: root,
      stdio: "inherit",
      env,
    });
    if (build.status !== 0) fail("next build failed");
  }

  console.log(`[e2e] starting production server on http://127.0.0.1:${port} (db: ${dbPath})`);
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: root,
    stdio: "inherit",
    env,
  });

  let stopping = false;
  function shutdown(code) {
    if (stopping) return;
    stopping = true;
    sink.server.close();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      // Give Windows a moment to release the SQLite/WAL file handles before
      // removing the per-run mkdtemp directory (best effort only).
      setTimeout(() => {
        try {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        } catch {
          // best effort; the OS temp cleaner will eventually remove it
        }
        process.exit(code);
      }, 200);
    };
    if (server.exitCode !== null || server.signalCode !== null) {
      finish();
      return;
    }
    server.once("exit", finish);
    try {
      server.kill();
    } catch {
      finish();
    }
    setTimeout(finish, 2000);
  }
  server.on("exit", (code) => shutdown(code ?? 0));
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    try {
      process.on(signal, () => shutdown(0));
    } catch {
      // signal not supported on this platform
    }
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
