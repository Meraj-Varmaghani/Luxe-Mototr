import { chromium, defineConfig, devices } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.E2E_PORT ?? 3311);
const BASE_URL = `http://127.0.0.1:${PORT}`;

// Unique per-run throwaway database and runtime folders under the OS temp
// directory, validated and wiped by tests/e2e/launch.mjs. Never data/,
// uploads/ or backups/ of the working copy.
let DB_PATH = process.env.E2E_DB_PATH;
if (!DB_PATH) {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-motors-e2e-"));
  DB_PATH = path.join(runDir, "e2e.db");
  // Only read by global-teardown.mjs; a caller-supplied E2E_DB_PATH is never deleted.
  process.env.E2E_RUN_DIR = runDir;
}
process.env.E2E_DB_PATH = DB_PATH;

/**
 * CI installs Playwright's bundled Chromium (`npx playwright install chromium`).
 * Where that download is unavailable, fall back to an already installed
 * Chrome or Edge so the suite still runs against a real branded browser.
 */
function browserChannel(): "chrome" | "msedge" | undefined {
  const override = process.env.E2E_CHANNEL;
  if (override === "chrome" || override === "msedge") return override;
  if (fs.existsSync(chromium.executablePath())) return undefined;
  if (process.platform !== "win32") return undefined;
  const installed: Array<["chrome" | "msedge", string[]]> = [
    [
      "chrome",
      [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      ],
    ],
    [
      "msedge",
      [
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      ],
    ],
  ];
  for (const [channel, candidates] of installed) {
    if (candidates.some((candidate) => fs.existsSync(candidate))) return channel;
  }
  return undefined;
}

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /.*\.spec\.ts/,
  globalTeardown: "./tests/e2e/global-teardown.mjs",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  // Flaky tests are bugs: no automatic retries to hide them.
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["github"], ["list"], ["html", { open: "never", outputFolder: "playwright-report" }]]
    : [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: BASE_URL,
    locale: "fa-IR",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: browserChannel(),
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: {
    command: "node tests/e2e/launch.mjs",
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "pipe",
    stderr: "pipe",
    // POSIX: let launch.mjs stop Next and remove its temp dir itself. Windows
    // ignores this and uses force-kill; global-teardown.mjs covers cleanup.
    gracefulShutdown: { signal: "SIGTERM", timeout: 3_000 },
    env: {
      E2E_PORT: String(PORT),
      E2E_DB_PATH: DB_PATH,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
