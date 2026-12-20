import { flushOutbox, smtpConfigured } from "./mailer";
import { runMaintenanceIfDue } from "./maintenance";

type GlobalWithJobs = typeof globalThis & { __luxeJobsStarted?: boolean };
const globalCache = globalThis as GlobalWithJobs;

const TICK_MS = 5 * 60 * 1000;

async function tick(): Promise<void> {
  try {
    if (smtpConfigured()) {
      const result = await flushOutbox(20);
      if (result.sent || result.failed) {
        console.info(`[mail] flush sent=${result.sent} failed=${result.failed}`);
      }
    }
    runMaintenanceIfDue();
  } catch (error) {
    console.error(`[jobs] tick failed: ${error instanceof Error ? error.message : "unknown"}`);
  }
}

/**
 * Background worker for the self-hosted (single-process) deployment:
 * retries queued mail and runs the daily backup/retention job.
 * Nothing here is needed for a form request to succeed.
 */
export function startBackgroundJobs(): void {
  if (globalCache.__luxeJobsStarted) return;
  globalCache.__luxeJobsStarted = true;

  const timer = setInterval(() => {
    void tick();
  }, TICK_MS);
  // Do not keep short-lived processes (build, scripts) alive.
  timer.unref?.();

  // First pass shortly after boot, so a missed daily run is caught immediately.
  setTimeout(() => {
    void tick();
  }, 5_000).unref?.();
}
