import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { resolveMfaEnforcement } from "../mfa-policy";
import { isPlaceholderSalt } from "../secrets";

describe("MFA enforcement policy", () => {
  it("defaults to required in production and optional elsewhere", () => {
    expect(resolveMfaEnforcement({ NODE_ENV: "production" })).toBe("required");
    expect(resolveMfaEnforcement({ NODE_ENV: "development" })).toBe("optional");
    expect(resolveMfaEnforcement({ NODE_ENV: "test" })).toBe("optional");
    expect(resolveMfaEnforcement({})).toBe("optional");
  });

  it("honours an explicit MFA_ENFORCEMENT override", () => {
    expect(resolveMfaEnforcement({ NODE_ENV: "production", MFA_ENFORCEMENT: "optional" })).toBe("optional");
    expect(resolveMfaEnforcement({ NODE_ENV: "development", MFA_ENFORCEMENT: "required" })).toBe("required");
    expect(resolveMfaEnforcement({ NODE_ENV: "production", MFA_ENFORCEMENT: " REQUIRED " })).toBe("required");
  });

  it("falls back to the environment default for an unrecognised value", () => {
    expect(resolveMfaEnforcement({ NODE_ENV: "production", MFA_ENFORCEMENT: "sometimes" })).toBe("required");
    expect(resolveMfaEnforcement({ NODE_ENV: "development", MFA_ENFORCEMENT: "sometimes" })).toBe("optional");
  });
});

describe("preflight secret checks", () => {
  it("flags published or placeholder salts but accepts generated salts", () => {
    expect(isPlaceholderSalt("change-me-to-a-long-random-string")).toBe(true);
    expect(isPlaceholderSalt("rate-limit-salt-change-me")).toBe(true);
    expect(isPlaceholderSalt("my-placeholder-value-1234567890")).toBe(true);
    expect(isPlaceholderSalt(crypto.randomBytes(32).toString("hex"))).toBe(false);
    expect(isPlaceholderSalt("0123456789abcdef0123456789abcdef")).toBe(false);
  });
});
