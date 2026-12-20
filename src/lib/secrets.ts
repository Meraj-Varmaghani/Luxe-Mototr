/**
 * Pure secret-shape checks shared by the running app and `scripts/preflight.mjs`.
 * Kept free of `next/server` so a plain Node process can load it.
 */

/** Published sample values that must never protect real visitor data. */
const PLACEHOLDER_SALTS = new Set([
  "change-me-to-a-long-random-string",
  "change-me",
  "changeme",
  "local-dev-only-change-me",
  "secret",
]);

/** Obvious sample markers inside a longer value (e.g. "my-change-me-salt-123"). */
const PLACEHOLDER_MARKERS = /change[-_ ]?me|placeholder|example|dev[-_ ]?only/i;

export function isPlaceholderSalt(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return trimmed.length < 16 || PLACEHOLDER_SALTS.has(trimmed) || PLACEHOLDER_MARKERS.test(trimmed);
}
