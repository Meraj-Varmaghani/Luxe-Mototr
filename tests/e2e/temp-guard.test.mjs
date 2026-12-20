import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { resolveSafeTempRoot, sweepStaleTempRoots } from "./temp-guard.mjs";

const tmpBase = path.resolve(os.tmpdir());
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("accepts a luxe-motors-e2e* directory strictly under the OS temp directory", () => {
  const dbPath = path.join(tmpBase, "luxe-motors-e2e-unit", "e2e.db");
  assert.equal(
    resolveSafeTempRoot(dbPath, { tmpDir: tmpBase, repoRoot }),
    path.join(tmpBase, "luxe-motors-e2e-unit"),
  );
});

test("rejects a matching directory outside the OS temp directory", () => {
  const outside = path.resolve(tmpBase, "..", "luxe-motors-e2e-outside", "e2e.db");
  assert.throws(
    () => resolveSafeTempRoot(outside, { tmpDir: tmpBase, repoRoot }),
    /outside the OS temp directory/,
  );
});

test("rejects the temp directory itself and non-matching child folders", () => {
  assert.throws(() => resolveSafeTempRoot(path.join(tmpBase, "e2e.db"), { tmpDir: tmpBase, repoRoot }), /refusing to use/);
  assert.throws(
    () =>
      resolveSafeTempRoot(path.join(tmpBase, "luxe-motors-e2e-ok", "..", "not-e2e", "e2e.db"), {
        tmpDir: tmpBase,
        repoRoot,
      }),
    /refusing to use/,
  );
  assert.throws(
    () => resolveSafeTempRoot(path.join(tmpBase, "luxe-motors-e2e-ok", "..", "..", "e2e.db"), { tmpDir: tmpBase, repoRoot }),
    /refusing to use/,
  );
});

test("rejects a matching directory inside the working copy", () => {
  const insideRepo = path.join(repoRoot, "luxe-motors-e2e-inside", "e2e.db");
  assert.throws(
    () => resolveSafeTempRoot(insideRepo, { tmpDir: path.dirname(repoRoot), repoRoot }),
    /outside the working copy/,
  );
});

test("requires E2E_DB_PATH", () => {
  assert.throws(() => resolveSafeTempRoot("", { tmpDir: tmpBase, repoRoot }), /E2E_DB_PATH is required/);
});

test("sweeps leftover run folders but keeps the current run and unrelated folders", () => {
  const base = fs.mkdtempSync(path.join(tmpBase, "sweep-test-"));
  try {
    const stale = path.join(base, "luxe-motors-e2e-stale");
    const current = path.join(base, "luxe-motors-e2e-current");
    const unrelated = path.join(base, "not-an-e2e-run");
    for (const dir of [stale, current, unrelated]) fs.mkdirSync(dir);
    fs.writeFileSync(path.join(stale, "e2e.db"), "");
    fs.writeFileSync(path.join(current, "e2e.db"), "");

    assert.equal(sweepStaleTempRoots({ tmpDir: base, repoRoot, keep: current }), 1);
    assert.equal(fs.existsSync(stale), false);
    assert.equal(fs.existsSync(path.join(current, "e2e.db")), true);
    assert.equal(fs.existsSync(unrelated), true);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
