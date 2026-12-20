import { getTrustedClientIp, hashIp } from "./http";
import { rateLimit, type RateLimitResult } from "./rate-limit";

/**
 * Authentication rate limits are deliberately not one shared bucket.
 *
 * - Each purpose (password step, second factor) has its own counter.
 * - When a trusted proxy supplies a real client address, that address gets a
 *   bucket. Two addresses never share one.
 * - With `TRUST_PROXY_HOPS=0` the address is unknown and rotating a forged
 *   header must not buy attempts. An unknown address therefore gets **no
 *   rejecting bucket**: the per-account lockout (`login-guard.ts`) is the
 *   control, and a high non-rejecting counter only produces an operator log.
 *   One anonymous caller can never lock every admin out again.
 */
export type AuthRatePurpose = "login" | "mfa";

export const AUTH_RATE_LIMITS = {
  login: {
    limit: 20,
    windowMs: 15 * 60 * 1000,
    unknownCeiling: 600,
    unknownWindowMs: 15 * 60 * 1000,
  },
  mfa: {
    limit: 20,
    windowMs: 15 * 60 * 1000,
    unknownCeiling: 600,
    unknownWindowMs: 15 * 60 * 1000,
  },
} as const;

let lastUnknownWarning = 0;
const UNKNOWN_WARN_INTERVAL_MS = 60 * 60 * 1000;

export function authRateLimit(purpose: AuthRatePurpose, request: Request): RateLimitResult {
  const config = AUTH_RATE_LIMITS[purpose];
  const ip = getTrustedClientIp(request);

  if (!ip) {
    const observed = rateLimit(
      `auth:${purpose}:untrusted`,
      config.unknownCeiling,
      config.unknownWindowMs,
    );
    if (!observed.ok && Date.now() - lastUnknownWarning > UNKNOWN_WARN_INTERVAL_MS) {
      lastUnknownWarning = Date.now();
      console.warn(
        `[security] auth:${purpose} exceeded ${config.unknownCeiling} requests without a trusted client address; per-account lockout still applies and no caller is blocked globally.`,
      );
    }
    return { ok: true, retryAfter: 0, remaining: observed.remaining };
  }

  return rateLimit(`auth:${purpose}:ip:${hashIp(ip)}`, config.limit, config.windowMs);
}
