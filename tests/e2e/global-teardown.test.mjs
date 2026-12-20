import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import globalTeardown from "./global-teardown.mjs";

const tmpBase = path.resolve(os.tmpdir());

function withRunDir(runDir, fn) {
  const previous = process.env.E2E_RUN_DIR;
  process.env.E2E_RUN_DIR = runDir;
  return Promise.resolve(fn()).finally(() => {
    if (previous === undefined) delete process.env.E2E_RUN_DIR;
    else process.env.E2E_RUN_DIR = previous;
  });
}

test("removes a validated per-run temp directory", async () => {
  const runDir = fs.mkdtempSync(path.join(tmpBase, "luxe-motors-e2e-teardown-"));
  fs.writeFileSync(path.join(runDir, "e2e.db"), "");
  await withRunDir(runDir, () => globalTeardown());
  assert.equal(fs.existsSync(runDir), false);
});

test("refuses E2E_RUN_DIR that is not a luxe-motors-e2e* folder and leaves it intact", async () => {
  const runDir = fs.mkdtempSync(path.join(tmpBase, "not-e2e-teardown-"));
  fs.writeFileSync(path.join(runDir, "sentinel.txt"), "keep");
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(String(message));
  try {
    await withRunDir(runDir, () => globalTeardown());
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(fs.existsSync(path.join(runDir, "sentinel.txt")), true);
  assert.ok(warnings.some((line) => line.includes("skipping temp cleanup")), "expected a warning");
  fs.rmSync(runDir, { recursive: true, force: true });
});

test("refuses a matching name outside the OS temp directory", async () => {
  const outsideBase = path.dirname(tmpBase);
  const runDir = fs.mkdtempSync(path.join(outsideBase, "luxe-motors-e2e-outside-"));
  fs.writeFileSync(path.join(runDir, "sentinel.txt"), "keep");
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(String(message));
  try {
    await withRunDir(runDir, () => globalTeardown());
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(fs.existsSync(path.join(runDir, "sentinel.txt")), true);
  assert.ok(warnings.some((line) => line.includes("outside the OS temp directory")), "expected a warning");
  fs.rmSync(runDir, { recursive: true, force: true });
});
