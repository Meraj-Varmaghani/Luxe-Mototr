import { NextResponse } from "next/server";
import crypto from "node:crypto";
import type { ZodError } from "zod";
import { isPlaceholderSalt } from "./secrets";

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    fields?: Array<{ field: string; message: string }>;
  };
};

export function jsonError(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
): NextResponse<ApiErrorBody> {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export function validationError(error: ZodError): NextResponse<ApiErrorBody> {
  const fields = error.issues.map((issue) => ({
    field: issue.path.join(".") || "_",
    message: issue.message,
  }));
  return NextResponse.json(
    {
      error: {
        code: "validation_failed",
        message: "اطلاعات ارسال‌شده معتبر نیست.",
        fields,
      },
    },
    { status: 422 },
  );
}

const MAX_TRUSTED_HOPS = 8;
const UNKNOWN_CLIENT = "unknown";
const DEV_IP_SALT = "local-dev-only-change-me";

export { isPlaceholderSalt } from "./secrets";

/** `TRUST_PROXY_HOPS` as a number: 0 when unset or invalid, capped at 8. */
export function trustProxyHops(): number {
  const raw = process.env.TRUST_PROXY_HOPS?.trim();
  if (!raw) return 0;
  const hops = Number(raw);
  if (!Number.isInteger(hops) || hops < 0) return 0;
  return Math.min(hops, MAX_TRUSTED_HOPS);
}

/**
 * Client address for rate limits and stored IP hashes.
 *
 * Route handlers receive a Web `Request` with no socket address, so with
 * `TRUST_PROXY_HOPS=0` no address header is trusted and `null` is returned.
 * Behind N proxies set `TRUST_PROXY_HOPS=N`; the address is then the entry N
 * positions from the right — the one our own proxy appended — never a value
 * the client wrote.
 *
 * Authentication limiters (`lib/auth-rate-limit.ts`) never reject when this
 * is `null`; they rely on the per-account lockout instead. Form limiters keep
 * using `getClientIp`, whose `"unknown"` fallback is their documented shared
 * abuse cap.
 */
export function getTrustedClientIp(request: Request): string | null {
  const hops = trustProxyHops();
  if (hops === 0) return null;

  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return chain[chain.length - hops] ?? null;
}

export function getClientIp(request: Request): string {
  return getTrustedClientIp(request) ?? UNKNOWN_CLIENT;
}

let missingSaltLogged = false;

function ipHashSalt(): string {
  const salt = process.env.IP_HASH_SALT?.trim();
  if (salt && !isPlaceholderSalt(salt)) return salt;
  if (process.env.NODE_ENV !== "production") return DEV_IP_SALT;
  // A published constant salt makes stored IPv4 hashes reversible by brute force.
  if (!missingSaltLogged) {
    missingSaltLogged = true;
    console.error(
      "[security] IP_HASH_SALT is missing or still a published sample value; refusing to store IP hashes with a guessable salt.",
    );
  }
  throw new Error("IP_HASH_SALT is not set to a real secret");
}

export function hashIp(ip: string): string {
  return crypto.createHash("sha256").update(`${ipHashSalt()}:${ip}`).digest("hex");
}

/** `sara@example.com` -> `s***@example.com` */
export function maskEmail(value: string): string {
  const trimmed = value.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

/** `09121234567` -> `***4567` */
export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length <= 4) return "***";
  return `***${digits.slice(-4)}`;
}

export function maskContact(value: string): string {
  const trimmed = value.trim();
  if (trimmed.includes("@")) return maskEmail(trimmed);
  if (/^[0-9+\s()-]{5,}$/.test(trimmed)) return maskPhone(trimmed);
  return trimmed.length <= 2 ? "***" : `***${trimmed.slice(-2)}`;
}

export function sanitizeForLog(value: string): string {
  return value.replace(/[\r\n\t]/g, " ").slice(0, 200);
}

/**
 * Bounded integer query parameter. SQLite rejects `LIMIT 1.5` with a datatype
 * error and turns a huge OFFSET into a 500, so clamp before the query runs.
 */
export function parseIntegerParam(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}
