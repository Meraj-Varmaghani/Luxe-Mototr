import { describe, expect, it } from "vitest";
import type { Car } from "../cars";
import {
  CAR_BODY_TYPES,
  CAR_BRANDS,
  carInputSchema,
  carSlugSchema,
  DEFAULT_CAR_IMAGE,
  DEFAULT_CARS_PAGE,
  imageOrDefault,
  isStoredImagePath,
  likePattern,
  MAX_CAR_PRICE,
  MAX_CARS_PAGE,
  MAX_DESCRIPTION,
  MAX_DISCOUNT,
  MIN_CAR_PRICE,
  parseCarQuery,
  parseStringArray,
  parseStringRecord,
  rowToCar,
  serializeCar,
  type CarRow,
} from "../cars-schema";

const minimal = { name: "BMW M4", brand: "bmw", type: "coupe", price: 50_000 };

function messages(payload: Record<string, unknown>): string[] {
  const result = carInputSchema.safeParse(payload);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

function accepts(payload: Record<string, unknown>): boolean {
  return carInputSchema.safeParse(payload).success;
}

const UPLOADED = "/media/cars/123e4567-e89b-12d3-a456-426614174000.webp";

describe("carInputSchema constants", () => {
  it("exposes the limits and option lists used by the form", () => {
    expect(CAR_BRANDS).toEqual(["bmw", "mercedes", "ferrari", "porsche", "audi", "landrover"]);
    expect(CAR_BODY_TYPES).toEqual(["coupe", "sedan", "suv"]);
    expect([MIN_CAR_PRICE, MAX_CAR_PRICE, MAX_DISCOUNT, MAX_DESCRIPTION]).toEqual([
      1_000, 10_000_000, 90, 600,
    ]);
    expect([DEFAULT_CARS_PAGE, MAX_CARS_PAGE]).toEqual([60, 200]);
  });
});

describe("carInputSchema defaults and normalisation", () => {
  it("accepts a minimal input and fills every default", () => {
    const result = carInputSchema.safeParse(minimal);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      name: "BMW M4",
      brand: "bmw",
      type: "coupe",
      price: 50_000,
      discount: 0,
      featured: false,
      image: "",
      description: "",
      specs: {},
      features: [],
    });
  });

  it("accepts a full input and trims text fields", () => {
    const result = carInputSchema.safeParse({
      name: "  Ferrari 488 GTB  ",
      brand: "ferrari",
      type: "coupe",
      price: 220_000,
      discount: 10,
      featured: true,
      image: ` ${UPLOADED} `,
      description: "  توضیح کامل  ",
      specs: { "حداکثر سرعت": "۳۳۰ کیلومتر بر ساعت" },
      features: ["  تزئینات فیبر کربن  ", "سیستم لانچ کنترل"],
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      name: "Ferrari 488 GTB",
      brand: "ferrari",
      type: "coupe",
      price: 220_000,
      discount: 10,
      featured: true,
      image: UPLOADED,
      description: "توضیح کامل",
      specs: { "حداکثر سرعت": "۳۳۰ کیلومتر بر ساعت" },
      features: ["تزئینات فیبر کربن", "سیستم لانچ کنترل"],
    });
  });

  it("rejects unknown keys instead of stripping them", () => {
    expect(accepts({ ...minimal, slug: "bmw-m4" })).toBe(false);
    expect(accepts({ ...minimal, createdAt: "2026-01-01" })).toBe(false);
  });
});

describe("carInputSchema field bounds", () => {
  it("requires name and brand and a known type", () => {
    expect(messages({ ...minimal, name: " a " })).toContain("نام خودرو را وارد کنید.");
    expect(accepts({ ...minimal, name: "AB" })).toBe(true);
    expect(messages({ ...minimal, name: "ا".repeat(81) })).toContain(
      "نام خودرو حداکثر ۸۰ کاراکتر باشد.",
    );
    expect(accepts({ ...minimal, name: "ا".repeat(80) })).toBe(true);
    expect(accepts({ ...minimal, brand: "tesla" })).toBe(false);
    expect(accepts({ ...minimal, type: "truck" })).toBe(false);
  });

  it("accepts each listed brand and body type", () => {
    for (const brand of CAR_BRANDS) expect(accepts({ ...minimal, brand })).toBe(true);
    for (const type of CAR_BODY_TYPES) expect(accepts({ ...minimal, type })).toBe(true);
  });

  it("bounds the price to whole numbers between one thousand and ten million", () => {
    expect(accepts({ ...minimal, price: MIN_CAR_PRICE })).toBe(true);
    expect(accepts({ ...minimal, price: MAX_CAR_PRICE })).toBe(true);
    expect(messages({ ...minimal, price: MIN_CAR_PRICE - 1 })).toContain("قیمت معتبر وارد کنید.");
    expect(messages({ ...minimal, price: MAX_CAR_PRICE + 1 })).toContain("قیمت بیش از حد مجاز است.");
    expect(messages({ ...minimal, price: 50_000.5 })).toContain("قیمت باید عدد صحیح باشد.");
    expect(accepts({ ...minimal, price: "50000" })).toBe(false);
  });

  it("bounds the discount to whole numbers from zero to ninety", () => {
    expect(accepts({ ...minimal, discount: 0 })).toBe(true);
    expect(accepts({ ...minimal, discount: MAX_DISCOUNT })).toBe(true);
    expect(messages({ ...minimal, discount: -1 })).toContain("تخفیف بین ۰ تا ۹۰ باشد.");
    expect(messages({ ...minimal, discount: MAX_DISCOUNT + 1 })).toContain("تخفیف بین ۰ تا ۹۰ باشد.");
    expect(messages({ ...minimal, discount: 1.5 })).toContain("تخفیف باید عدد صحیح باشد.");
  });

  it("requires a boolean featured flag", () => {
    expect(accepts({ ...minimal, featured: "true" })).toBe(false);
    expect(accepts({ ...minimal, featured: 1 })).toBe(false);
  });

  it("bounds the description to six hundred characters", () => {
    expect(accepts({ ...minimal, description: "د".repeat(MAX_DESCRIPTION) })).toBe(true);
    expect(messages({ ...minimal, description: "د".repeat(MAX_DESCRIPTION + 1) })).toContain(
      "توضیحات حداکثر ۶۰۰ کاراکتر باشد.",
    );
  });

  it("limits specs to twelve valid string pairs", () => {
    const specs = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, index) => [`key${index}`, "value"]));
    expect(accepts({ ...minimal, specs: specs(12) })).toBe(true);
    expect(messages({ ...minimal, specs: specs(13) })).toContain(
      "تعداد مشخصات فنی حداکثر ۱۲ مورد است.",
    );
    expect(messages({ ...minimal, specs: { "   ": "value" } })).toContain("مشخصات فنی معتبر نیست.");
    expect(messages({ ...minimal, specs: { ["k".repeat(41)]: "value" } })).toContain(
      "مشخصات فنی معتبر نیست.",
    );
    expect(accepts({ ...minimal, specs: { ["k".repeat(40)]: "value" } })).toBe(true);
    expect(messages({ ...minimal, specs: { key: "v".repeat(81) } })).toContain(
      "مشخصات فنی معتبر نیست.",
    );
    expect(accepts({ ...minimal, specs: { key: "v".repeat(80) } })).toBe(true);
    expect(accepts({ ...minimal, specs: { key: 5 } })).toBe(false);
    expect(accepts({ ...minimal, specs: ["a"] })).toBe(false);
  });

  it("limits features to twelve non-empty trimmed strings of sixty characters", () => {
    expect(accepts({ ...minimal, features: Array<string>(12).fill("ok") })).toBe(true);
    expect(accepts({ ...minimal, features: Array<string>(13).fill("ok") })).toBe(false);
    expect(accepts({ ...minimal, features: ["   "] })).toBe(false);
    expect(accepts({ ...minimal, features: ["x".repeat(60)] })).toBe(true);
    expect(accepts({ ...minimal, features: ["x".repeat(61)] })).toBe(false);
    expect(accepts({ ...minimal, features: [42] })).toBe(false);
  });
});

describe("carInputSchema image rule", () => {
  it("accepts an empty image, a bundled photo and an uploaded photo", () => {
    for (const image of [
      "",
      "   ",
      "/images/bmw-m4.webp",
      "/images/car-placeholder.svg",
      "/media/cars/123e4567-e89b-12d3-a456-426614174000.jpg",
      "/media/cars/123e4567-e89b-12d3-a456-426614174000.png",
      UPLOADED,
    ]) {
      expect(accepts({ ...minimal, image })).toBe(true);
    }
  });

  it("rejects data URLs, remote URLs, traversal and other formats", () => {
    for (const image of [
      "data:image/png;base64,iVBORw0KGgo=",
      "https://luxemotors.ir/images/bmw-m4.webp",
      "images/bmw-m4.webp",
      "/images/../data/luxe.db",
      "/images/a/b.png",
      "/images/",
      "/images/.hidden",
      "/media/cars/../../images/bmw-m4.webp",
      "/media/cars/123e4567-e89b-12d3-a456-426614174000.gif",
      "/media/cars/123e4567-e89b-12d3-a456-426614174000.jpeg",
      "/media/cars/123e4567-e89b-12d3-a456-42661417400.webp",
      "javascript:alert(1)",
    ]) {
      expect(messages({ ...minimal, image }).length).toBeGreaterThan(0);
    }
  });

  it("rejects an image path longer than one hundred sixty characters", () => {
    expect(accepts({ ...minimal, image: `/images/${"a".repeat(160)}` })).toBe(false);
  });
});

describe("isStoredImagePath", () => {
  it("accepts bundled names of one to sixty-one safe characters", () => {
    expect(isStoredImagePath("/images/a.svg")).toBe(true);
    expect(isStoredImagePath(`/images/${"a".repeat(61)}`)).toBe(true);
    expect(isStoredImagePath(`/images/${"a".repeat(62)}`)).toBe(false);
  });

  it("accepts only uuid file names under /media/cars", () => {
    expect(isStoredImagePath(UPLOADED)).toBe(true);
    expect(isStoredImagePath("/media/cars/00000000-0000-0000-0000-000000000000.jpg")).toBe(true);
    expect(isStoredImagePath("/media/cars/123E4567-E89B-12D3-A456-426614174000.webp")).toBe(false);
    expect(isStoredImagePath("/media/cars/photo.webp")).toBe(false);
    expect(isStoredImagePath("/media/cars/123e4567-e89b-12d3-a456-426614174000.webp.jpg")).toBe(
      false,
    );
  });

  it("rejects empty strings and anything that is not a stored path", () => {
    for (const value of ["", "/images/", "data:image/webp;base64,AAAA", "/etc/passwd", "foo.webp"]) {
      expect(isStoredImagePath(value)).toBe(false);
    }
  });
});

describe("imageOrDefault", () => {
  it("replaces blank images with the placeholder", () => {
    expect(imageOrDefault("")).toBe(DEFAULT_CAR_IMAGE);
    expect(imageOrDefault("   ")).toBe(DEFAULT_CAR_IMAGE);
  });

  it("keeps a stored path and trims it", () => {
    expect(imageOrDefault(` ${UPLOADED} `)).toBe(UPLOADED);
  });
});

describe("carSlugSchema", () => {
  it("accepts lowercase slugs and rejects anything else", () => {
    expect(carSlugSchema.safeParse("bmw-m4-2026").success).toBe(true);
    expect(carSlugSchema.safeParse("a").success).toBe(true);
    expect(carSlugSchema.safeParse("a".repeat(80)).success).toBe(true);
    for (const slug of ["", "-bmw", "BMW", "bmw m4", "bmw_m4", "a".repeat(81), "../bmw"]) {
      expect(carSlugSchema.safeParse(slug).success).toBe(false);
    }
  });
});

describe("serializeCar and JSON parsers", () => {
  const car = {
    specs: { "قدرت موتور": "۵۰۳ اسب بخار", گیربکس: "۸ سرعته" },
    features: ["هدآپ", "چرم"],
  };

  it("round-trips specs and features through JSON", () => {
    const { specsJson, featuresJson } = serializeCar(car);
    expect(specsJson).toBe(JSON.stringify(car.specs));
    expect(featuresJson).toBe(JSON.stringify(car.features));
    expect(parseStringRecord(specsJson)).toEqual(car.specs);
    expect(parseStringArray(featuresJson)).toEqual(car.features);
  });

  it("returns empty values for malformed or wrongly shaped JSON", () => {
    for (const raw of ["", "not json", "null", "42", '"text"', "[1,2]", "true"]) {
      expect(parseStringRecord(raw)).toEqual({});
    }
    for (const raw of ["", "not json", "null", "42", '"text"', '{"a":"b"}', "true"]) {
      expect(parseStringArray(raw)).toEqual([]);
    }
  });

  it("keeps only string entries and ignores other value types", () => {
    expect(parseStringRecord('{"a":"b","c":1,"d":null,"e":"f","g":true}')).toEqual({
      a: "b",
      e: "f",
    });
    expect(parseStringArray('["a", 3, null, "b", {"x":1}]')).toEqual(["a", "b"]);
  });
});

describe("rowToCar", () => {
  const row: CarRow = {
    slug: "bmw-m4",
    name: "BMW M4",
    brand: "bmw",
    body_type: "coupe",
    price: 120_000,
    discount: 5,
    featured: 1,
    image: "/images/bmw-m4.webp",
    description: "توضیح",
    specs_json: '{"a":"b"}',
    features_json: '["x"]',
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
  };

  it("maps a database row to a Car", () => {
    expect(rowToCar(row)).toEqual({
      slug: "bmw-m4",
      name: "BMW M4",
      brand: "bmw",
      type: "coupe",
      price: 120_000,
      discount: 5,
      featured: true,
      image: "/images/bmw-m4.webp",
      description: "توضیح",
      specs: { a: "b" },
      features: ["x"],
    });
  });

  it("round-trips every field of a Car", () => {
    const car: Car = {
      slug: "ferrari-488",
      name: "Ferrari 488 GTB",
      brand: "ferrari",
      type: "suv",
      price: 220_000,
      discount: 10,
      featured: false,
      image: UPLOADED,
      description: "شرح",
      specs: { "حداکثر سرعت": "۳۳۰ کیلومتر بر ساعت" },
      features: ["لانچ کنترل"],
    };
    const { specsJson, featuresJson } = serializeCar(car);
    const stored: CarRow = {
      slug: car.slug,
      name: car.name,
      brand: car.brand,
      body_type: car.type,
      price: car.price,
      discount: car.discount,
      featured: car.featured ? 1 : 0,
      image: car.image,
      description: car.description,
      specs_json: specsJson,
      features_json: featuresJson,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
    expect(rowToCar(stored)).toEqual(car);
  });

  it("falls back for an unknown body type and an unsafe image path", () => {
    expect(rowToCar({ ...row, body_type: "truck" }).type).toBe("coupe");
    expect(rowToCar({ ...row, body_type: "sedan" }).type).toBe("sedan");
    for (const image of ["/etc/passwd", "", "data:image/png;base64,AAAA"]) {
      expect(rowToCar({ ...row, image }).image).toBe(DEFAULT_CAR_IMAGE);
    }
  });

  it("falls back to empty specs and features for bad JSON", () => {
    expect(rowToCar({ ...row, specs_json: "{bad", features_json: "[bad" })).toMatchObject({
      specs: {},
      features: [],
    });
    expect(rowToCar({ ...row, specs_json: "[1]", features_json: '{"a":"b"}' })).toMatchObject({
      specs: {},
      features: [],
    });
  });

  it("maps zero to a false featured flag and coerces numeric columns", () => {
    expect(rowToCar({ ...row, featured: 0 }).featured).toBe(false);
    const coerced = rowToCar({
      ...row,
      price: "120000" as unknown as number,
      discount: "5" as unknown as number,
      featured: "1" as unknown as number,
    });
    expect(coerced.price).toBe(120_000);
    expect(coerced.discount).toBe(5);
    expect(coerced.featured).toBe(true);
  });
});

describe("parseCarQuery", () => {
  it("uses the defaults for an empty query", () => {
    expect(parseCarQuery(new URLSearchParams())).toEqual({ q: "", limit: 60, offset: 0 });
  });

  it("normalises the search term and caps it at eighty characters", () => {
    expect(parseCarQuery(new URLSearchParams({ q: "  فراري  " })).q).toBe("فراری");
    expect(parseCarQuery(new URLSearchParams({ q: "BMW   M4" })).q).toBe("bmw m4");
    expect(parseCarQuery(new URLSearchParams({ q: "a".repeat(100) })).q).toBe("a".repeat(80));
  });

  it("clamps limit between one and two hundred", () => {
    expect(parseCarQuery(new URLSearchParams({ limit: "10" })).limit).toBe(10);
    expect(parseCarQuery(new URLSearchParams({ limit: "0" })).limit).toBe(1);
    expect(parseCarQuery(new URLSearchParams({ limit: "-5" })).limit).toBe(1);
    expect(parseCarQuery(new URLSearchParams({ limit: "500" })).limit).toBe(200);
    expect(parseCarQuery(new URLSearchParams({ limit: "12.9" })).limit).toBe(12);
    expect(parseCarQuery(new URLSearchParams({ limit: "abc" })).limit).toBe(60);
    expect(parseCarQuery(new URLSearchParams({ limit: "Infinity" })).limit).toBe(60);
  });

  it("floors an empty limit to its minimum of one", () => {
    expect(parseCarQuery(new URLSearchParams("limit=")).limit).toBe(1);
  });

  it("clamps offset between zero and one million", () => {
    expect(parseCarQuery(new URLSearchParams({ offset: "30" })).offset).toBe(30);
    expect(parseCarQuery(new URLSearchParams({ offset: "-10" })).offset).toBe(0);
    expect(parseCarQuery(new URLSearchParams({ offset: "5.9" })).offset).toBe(5);
    expect(parseCarQuery(new URLSearchParams({ offset: "2e6" })).offset).toBe(1_000_000);
    expect(parseCarQuery(new URLSearchParams({ offset: "abc" })).offset).toBe(0);
    expect(parseCarQuery(new URLSearchParams({ offset: "Infinity" })).offset).toBe(0);
  });
});

describe("likePattern", () => {
  it("wraps a plain term in wildcards", () => {
    expect(likePattern("m4")).toBe("%m4%");
    expect(likePattern("")).toBe("%%");
  });

  it("escapes percent, underscore and backslash", () => {
    expect(likePattern("100%")).toBe("%100\\%%");
    expect(likePattern("m_4")).toBe("%m\\_4%");
    expect(likePattern("a\\b")).toBe("%a\\\\b%");
    expect(likePattern("\\%_")).toBe("%\\\\\\%\\_%");
  });
});
