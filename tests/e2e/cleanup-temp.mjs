/**
 * Best-effort cleanup for the per-run mkdtemp directory created by
 * playwright.config.ts.
 *
 * Playwright runs global teardown BEFORE it stops the webServer, so on Windows
 * the SQLite/WAL files may still be locked when tests finish. This helper
 * retries the validated delete for a few seconds; it is spawned detached by
 * tests/e2e/global-teardown.mjs only when the synchronous attempt fails.
 *
 * Usage: node tests/e2e/cleanup-temp.mjs <runDir>
 */
import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { resolveSafeTempRoot } from "./temp-guard.cjs";

const runDir = process.argv[2];
if (!runDir) process.exit(1);

let safeDir;
try {
  safeDir = resolveSafeTempRoot(path.join(runDir, "e2e.db"), { repoRoot: process.cwd() });
} catch {
  process.exit(1);
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try {
    fs.rmSync(safeDir, { recursive: true, force: true });
  } catch {
    // still locked by the shutting-down Next server
  }
  if (!fs.existsSync(safeDir)) process.exit(0);
  await delay(250);
}
process.exit(0);
