import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPlaceholderSalt, parseIntegerParam } from "../http";

describe("isPlaceholderSalt", () => {
  it("rejects the published sample values", () => {
    expect(isPlaceholderSalt("change-me-to-a-long-random-string")).toBe(true);
    expect(isPlaceholderSalt("CHANGE-ME")).toBe(true);
    expect(isPlaceholderSalt("local-dev-only-change-me")).toBe(true);
    expect(isPlaceholderSalt("   ")).toBe(true);
  });

  it("rejects anything too short to be a secret", () => {
    expect(isPlaceholderSalt("short")).toBe(true);
    expect(isPlaceholderSalt("123456789012345")).toBe(true);
  });

  it("accepts a generated 32-byte hex secret", () => {
    expect(isPlaceholderSalt(crypto.randomBytes(32).toString("hex"))).toBe(false);
    expect(isPlaceholderSalt(crypto.randomBytes(32).toString("base64url"))).toBe(false);
  });
});

describe("parseIntegerParam", () => {
  it("falls back for missing, empty and non-numeric values", () => {
    expect(parseIntegerParam(null, 20, 1, 100)).toBe(20);
    expect(parseIntegerParam("", 20, 1, 100)).toBe(20);
    expect(parseIntegerParam("abc", 20, 1, 100)).toBe(20);
    expect(parseIntegerParam("1.5", 20, 1, 100)).toBe(1); // truncated, never reaches SQLite as 1.5
    expect(parseIntegerParam("1e308", 20, 1, 100)).toBe(100);
  });

  it("clamps to the allowed range", () => {
    expect(parseIntegerParam("-5", 0, 0, 1_000_000)).toBe(0);
    expect(parseIntegerParam("999", 50, 1, 100)).toBe(100);
    expect(parseIntegerParam("0", 50, 1, 100)).toBe(1);
  });
});
