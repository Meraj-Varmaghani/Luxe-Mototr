/**
 * Next.js calls this once when the server process starts.
 * Only the Node.js runtime gets the DB/mail worker; the edge runtime skips it.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { startBackgroundJobs } = await import("./lib/jobs");
  startBackgroundJobs();
}
