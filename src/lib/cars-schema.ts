import { z } from "zod";
import type { BodyType, Car } from "./cars";
import { normalizeFa } from "./format";

/**
 * Pure rules for car inventory: the single Zod schema the browser form and the
 * route handlers share, plus row <-> Car mapping. No database or Node imports,
 * so the whole file runs in Vitest and in the browser bundle.
 */

export const CAR_BRANDS = ["bmw", "mercedes", "ferrari", "porsche", "audi", "landrover"] as const;
export const CAR_BODY_TYPES = ["coupe", "sedan", "suv"] as const;

export const DEFAULT_CAR_IMAGE = "/images/car-placeholder.svg";
export const MIN_CAR_PRICE = 1_000;
export const MAX_CAR_PRICE = 10_000_000;
export const MAX_DISCOUNT = 90;
export const MAX_DESCRIPTION = 600;

export const MAX_CARS_PAGE = 200;
export const DEFAULT_CARS_PAGE = 60;

/** Uploaded photos live under /media/cars/<uuid>.<ext>; bundled photos under /images/. */
const BUNDLED_IMAGE = /^\/images\/[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;
const UPLOADED_IMAGE = /^\/media\/cars\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;

export function isStoredImagePath(value: string): boolean {
  return BUNDLED_IMAGE.test(value) || UPLOADED_IMAGE.test(value);
}

const specsSchema = z
  .record(z.string(), z.string())
  .refine((value) => Object.keys(value).length <= 12, "تعداد مشخصات فنی حداکثر ۱۲ مورد است.")
  .refine(
    (value) =>
      Object.entries(value).every(
        ([key, item]) => key.trim().length > 0 && key.length <= 40 && item.length <= 80,
      ),
    "مشخصات فنی معتبر نیست.",
  )
  .default({});

export const carInputSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(2, "نام خودرو را وارد کنید.")
    .max(80, "نام خودرو حداکثر ۸۰ کاراکتر باشد."),
  brand: z.enum(CAR_BRANDS),
  type: z.enum(CAR_BODY_TYPES),
  price: z
    .number()
    .int("قیمت باید عدد صحیح باشد.")
    .min(MIN_CAR_PRICE, "قیمت معتبر وارد کنید.")
    .max(MAX_CAR_PRICE, "قیمت بیش از حد مجاز است."),
  discount: z
    .number()
    .int("تخفیف باید عدد صحیح باشد.")
    .min(0, "تخفیف بین ۰ تا ۹۰ باشد.")
    .max(MAX_DISCOUNT, "تخفیف بین ۰ تا ۹۰ باشد.")
    .default(0),
  featured: z.boolean().default(false),
  image: z
    .string()
    .trim()
    .max(160)
    .refine((value) => value === "" || isStoredImagePath(value), "مسیر تصویر معتبر نیست.")
    .default(""),
  description: z
    .string()
    .trim()
    .max(MAX_DESCRIPTION, "توضیحات حداکثر ۶۰۰ کاراکتر باشد.")
    .default(""),
  specs: specsSchema,
  features: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
});

/** What the browser sends; optional fields may be omitted. */
export type CarDraft = z.input<typeof carInputSchema>;
/** What the server stores; defaults applied. */
export type CarInput = z.infer<typeof carInputSchema>;

export const carSlugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);

export function imageOrDefault(image: string): string {
  return image.trim() === "" ? DEFAULT_CAR_IMAGE : image.trim();
}

export function serializeCar(car: Pick<Car, "specs" | "features">): {
  specsJson: string;
  featuresJson: string;
} {
  return { specsJson: JSON.stringify(car.specs), featuresJson: JSON.stringify(car.features) };
}

export function parseStringRecord(raw: string): Record<string, string> {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const entries = Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    );
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

export function parseStringArray(raw: string): string[] {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export type CarRow = {
  slug: string;
  name: string;
  brand: string;
  body_type: string;
  price: number;
  discount: number;
  featured: number;
  image: string;
  description: string;
  specs_json: string;
  features_json: string;
  created_at: string;
  updated_at: string;
};

export function rowToCar(row: CarRow): Car {
  const type = (CAR_BODY_TYPES as readonly string[]).includes(row.body_type)
    ? (row.body_type as BodyType)
    : "coupe";
  return {
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    type,
    price: Number(row.price),
    discount: Number(row.discount),
    featured: Number(row.featured) === 1,
    image: isStoredImagePath(row.image) ? row.image : DEFAULT_CAR_IMAGE,
    description: row.description,
    specs: parseStringRecord(row.specs_json),
    features: parseStringArray(row.features_json),
  };
}

export type CarQuery = { q: string; limit: number; offset: number };

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const value = Number(raw ?? Number.NaN);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function parseCarQuery(params: URLSearchParams): CarQuery {
  return {
    q: normalizeFa(params.get("q") ?? "").slice(0, 80),
    limit: clampInt(params.get("limit"), DEFAULT_CARS_PAGE, 1, MAX_CARS_PAGE),
    offset: clampInt(params.get("offset"), 0, 0, 1_000_000),
  };
}

/** `%` and `_` are LIKE wildcards; a search for "m_4" must not match "m14". */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}
