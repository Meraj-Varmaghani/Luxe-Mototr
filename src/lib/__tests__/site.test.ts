import { afterEach, describe, expect, it, vi } from "vitest";
import { ROUTES, SITE } from "../site";

describe("SITE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("holds the Persian identity of the dealership", () => {
    expect(SITE.name).toBe("لوکس موتورز");
    expect(SITE.ogImage).toBe("/images/bmw-m4.webp");
  });

  it("publishes no invented contact details by default", () => {
    expect(SITE.phone).toBe("");
    expect(SITE.email).toBe("");
    expect(SITE.address.city).toBe("");
    expect(SITE.address.country).toBe("IR");
  });

  it("reads real contact details from the environment", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_CONTACT_PHONE", "021-12345678");
    vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", "info@luxemotors.ir");
    vi.stubEnv("NEXT_PUBLIC_ADDRESS_CITY", "تهران");
    const { SITE: configured } = await import("../site");
    expect(configured.phone).toBe("021-12345678");
    expect(configured.email).toBe("info@luxemotors.ir");
    expect(configured.address.city).toBe("تهران");
  });

  it("defaults the canonical URL to the production domain without a trailing slash", () => {
    vi.resetModules();
    expect(SITE.url).toBe("https://luxemotors.ir");
    expect(SITE.url.endsWith("/")).toBe(false);
  });

  it("uses NEXT_PUBLIC_SITE_URL and strips one trailing slash", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://staging.luxemotors.ir/");
    const { SITE: staging } = await import("../site");
    expect(staging.url).toBe("https://staging.luxemotors.ir");
  });

  it("lists the public routes as absolute paths", () => {
    expect(ROUTES).toEqual(["/", "/cars", "/about", "/contact", "/terms", "/privacy"]);
    for (const route of ROUTES) {
      expect(route.startsWith("/")).toBe(true);
    }
  });
});
