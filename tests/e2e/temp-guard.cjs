// CommonJS on purpose: Playwright loads *.spec.ts (and everything they import)
// through its CommonJS transform, while global-teardown.mjs is loaded as an ES
// module. With a shared .mjs the worker's CommonJS-compiled copy was reused by
// the main process as ESM and the named exports disappeared on CI; a .cjs guard
// is compiled the same way for every caller.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- .cjs helper must stay CommonJS for Playwright
const fs = require("node:fs");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- .cjs helper must stay CommonJS for Playwright
const os = require("node:os");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- .cjs helper must stay CommonJS for Playwright
const path = require("node:path");

/** True when target is strictly inside base (same path or outside fails). */
function isInside(base, target) {
  const relative = path.relative(base, target);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/**
 * Validates the directory that owns an E2E database and will be deleted by
 * tests/e2e/launch.mjs before each run. Throws before any caller deletes
 * anything unless the path is a luxe-motors-e2e* directory strictly inside
 * the OS temp directory (and, when repoRoot is passed, outside the repo).
 *
 * @param {string} dbPath
 * @param {{ tmpDir?: string, repoRoot?: string }} [options]
 * @returns {string}
 */
function resolveSafeTempRoot(dbPath, { tmpDir = os.tmpdir(), repoRoot } = {}) {
  if (!dbPath || typeof dbPath !== "string") {
    throw new Error("E2E_DB_PATH is required (set by playwright.config.ts).");
  }
  const resolvedDb = path.resolve(dbPath);
  const tempRoot = path.dirname(resolvedDb);
  const tmpBase = path.resolve(tmpDir);

  if (!path.basename(tempRoot).startsWith("luxe-motors-e2e")) {
    throw new Error(
      `refusing to use ${tempRoot}: E2E_DB_PATH must point inside a luxe-motors-e2e* folder under the OS temp directory.`,
    );
  }
  if (!isInside(tmpBase, tempRoot)) {
    throw new Error(
      `refusing to use ${tempRoot}: E2E_DB_PATH is outside the OS temp directory (${tmpBase}).`,
    );
  }
  // If the directory already exists, also validate its real location so a
  // symlink placed inside temp cannot redirect the recursive delete elsewhere.
  if (fs.existsSync(tempRoot)) {
    const realTmp = fs.realpathSync(tmpBase);
    const realRoot = fs.realpathSync(tempRoot);
    if (!isInside(realTmp, realRoot)) {
      throw new Error(
        `refusing to use ${tempRoot}: resolved path ${realRoot} is outside the OS temp directory.`,
      );
    }
  }
  if (repoRoot) {
    const relativeToRepo = path.relative(path.resolve(repoRoot), tempRoot);
    if (relativeToRepo === "" || (!relativeToRepo.startsWith("..") && !path.isAbsolute(relativeToRepo))) {
      throw new Error(`refusing to use ${tempRoot}: E2E_DB_PATH must be outside the working copy.`);
    }
  }
  return tempRoot;
}

/**
 * Deletes luxe-motors-e2e* run folders left behind by earlier runs.
 *
 * Playwright stops the webServer AFTER global teardown, so on Windows the
 * SQLite/WAL files are still locked when the run ends and the per-run folder
 * cannot be removed then (the detached retry helper can be killed with the
 * Playwright process). launch.mjs therefore sweeps leftovers from previous
 * runs at start-up. Every candidate is re-validated with resolveSafeTempRoot
 * before deletion, the current run folder is kept, and folders that are still
 * in use are left for the next run.
 *
 * @param {{ tmpDir?: string, repoRoot?: string, keep?: string }} [options]
 * @returns {number} number of folders removed
 */
function sweepStaleTempRoots({ tmpDir = os.tmpdir(), repoRoot, keep } = {}) {
  const tmpBase = path.resolve(tmpDir);
  const keepPath = keep ? path.resolve(keep) : undefined;
  let removed = 0;
  let entries;
  try {
    entries = fs.readdirSync(tmpBase, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("luxe-motors-e2e")) continue;
    const candidate = path.join(tmpBase, entry.name);
    if (keepPath && path.resolve(candidate) === keepPath) continue;
    let safeDir;
    try {
      safeDir = resolveSafeTempRoot(path.join(candidate, "e2e.db"), { tmpDir: tmpBase, repoRoot });
    } catch {
      continue;
    }
    try {
      fs.rmSync(safeDir, { recursive: true, force: true });
      removed += 1;
    } catch {
      // still locked by a running suite: leave it for the next run
    }
  }
  return removed;
}

exports.resolveSafeTempRoot = resolveSafeTempRoot;
exports.sweepStaleTempRoots = sweepStaleTempRoots;
