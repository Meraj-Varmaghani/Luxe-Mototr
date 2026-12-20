import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSafeTempRoot } from "./temp-guard.cjs";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Removes the per-run temp directory created by playwright.config.ts.
 * Only directories created by this run (E2E_RUN_DIR) are touched; a caller
 * supplied E2E_DB_PATH is never deleted. Playwright stops the webServer after
 * global teardown, so when files are still locked (Windows) a detached helper
 * retries the validated delete once the server has exited.
 *
 * E2E_RUN_DIR comes from the environment, so it is re-validated with the same
 * guard as launch.mjs before anything is deleted: a luxe-motors-e2e* folder
 * strictly inside the OS temp directory and outside the working copy.
 */
export default async function globalTeardown() {
  const runDir = process.env.E2E_RUN_DIR;
  if (!runDir) return;

  let safeDir;
  try {
    safeDir = resolveSafeTempRoot(path.join(runDir, "e2e.db"), { repoRoot: process.cwd() });
  } catch (error) {
    console.warn(`[e2e] skipping temp cleanup: ${error instanceof Error ? error.message : error}`);
    return;
  }

  try {
    fs.rmSync(safeDir, { recursive: true, force: true });
  } catch {
    // handled by the detached retry helper below
  }
  if (!fs.existsSync(safeDir)) return;
  const child = spawn(process.execPath, [path.join(here, "cleanup-temp.mjs"), safeDir], {
    cwd: process.cwd(),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}
