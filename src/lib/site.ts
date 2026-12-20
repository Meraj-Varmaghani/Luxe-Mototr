/**
 * Single source of truth for public URLs and contact details used in
 * metadata, JSON-LD, sitemap and robots.
 *
 * Contact details are real business data, so they come from the environment
 * and are simply omitted when not configured: the site never invents an
 * address or phone number.
 */
export const SITE = {
  name: "لوکس موتورز",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://luxemotors.ir").replace(/\/$/, ""),
  phone: (process.env.NEXT_PUBLIC_CONTACT_PHONE ?? "").trim(),
  email: (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "").trim(),
  address: {
    street: (process.env.NEXT_PUBLIC_ADDRESS_STREET ?? "").trim(),
    city: (process.env.NEXT_PUBLIC_ADDRESS_CITY ?? "").trim(),
    region: (process.env.NEXT_PUBLIC_ADDRESS_REGION ?? "").trim(),
    country: "IR",
  },
  hours: (process.env.NEXT_PUBLIC_CONTACT_HOURS ?? "").trim(),
  ogImage: "/images/bmw-m4.webp",
} as const;

export const hasPhone = SITE.phone !== "";
export const hasEmail = SITE.email !== "";
export const hasAddress = SITE.address.street !== "" || SITE.address.city !== "";
export const hasHours = SITE.hours !== "";

export const ROUTES = ["/", "/cars", "/about", "/contact", "/terms", "/privacy"] as const;
