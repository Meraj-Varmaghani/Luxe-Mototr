import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { SEED_CARS, type Car } from "../cars";
import { DEFAULT_CAR_IMAGE, parseCarQuery, type CarInput } from "../cars-schema";

// db.ts reads DATABASE_PATH at import time, so it is imported dynamically only
// after this test has pointed it at its own temporary directory.
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "luxe-cars-repo-"));
const originalDbPath = process.env.DATABASE_PATH;
const dbGlobal = globalThis as typeof globalThis & { __luxeDb?: DatabaseSync };
let fileCounter = 0;

function closeDb(): void {
  try {
    dbGlobal.__luxeDb?.close();
  } catch {
    // Closing a handle twice during cleanup must not fail the test run.
  }
  delete dbGlobal.__luxeDb;
}

function tempFile(label: string): string {
  fileCounter += 1;
  return path.join(tmpRoot, `${fileCounter}-${label}.db`);
}

async function openAt(file: string) {
  closeDb();
  process.env.DATABASE_PATH = file;
  vi.resetModules();
  const dbModule = await import("../db");
  const repo = await import("../cars-repo");
  const seed = await import("../cars-seed");
  const db = dbModule.getDb();
  if (dbModule.databasePath() !== file || !file.startsWith(tmpRoot)) {
    throw new Error(`refusing to run against ${dbModule.databasePath()}`);
  }
  return { db, repo, seed };
}

function input(overrides: Partial<CarInput> = {}): CarInput {
  return {
    name: "BMW M4 Competition",
    brand: "bmw",
    type: "coupe",
    price: 120_000,
    discount: 0,
    featured: false,
    image: "",
    description: "",
    specs: {},
    features: [],
    ...overrides,
  };
}

afterEach(closeDb);

afterAll(() => {
  closeDb();
  if (originalDbPath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalDbPath;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("seeding", () => {
  it("inserts the three seed cars once and records the marker", async () => {
    const { db, repo, seed } = await openAt(tempFile("seed"));
    const list = repo.listCars({ q: "", limit: 200, offset: 0 });
    expect(list.total).toBe(3);
    expect(list.items.map((car: Car) => car.slug)).toEqual(SEED_CARS.map((car) => car.slug));
    for (const seeded of SEED_CARS) {
      expect(repo.findCar(seeded.slug)).toEqual(seeded);
    }
    const marker = db.prepare("SELECT value FROM app_meta WHERE key = ?").get("cars_seeded_at") as
      | { value: string }
      | undefined;
    expect(typeof marker?.value).toBe("string");
    expect(marker?.value.length).toBeGreaterThan(0);

    seed.seedCarsIfEmpty(db);
    expect(repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(3);
  });

  it("does not reseed after every car is deleted and the database is reopened", async () => {
    const file = tempFile("reseed");
    const first = await openAt(file);
    for (const seeded of SEED_CARS) {
      expect(first.repo.removeCar(seeded.slug)).toBe(true);
    }
    expect(first.repo.listCars({ q: "", limit: 200, offset: 0 })).toEqual({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    });

    const second = await openAt(file);
    expect(second.repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(0);
    const marker = second.db
      .prepare("SELECT value FROM app_meta WHERE key = 'cars_seeded_at'")
      .get() as { value: string } | undefined;
    expect(marker?.value).toBeTruthy();

    const restored = second.repo.restoreDefaultCars();
    expect(restored.map((car) => car.slug)).toEqual(SEED_CARS.map((car) => car.slug));
  });
});

describe("listCars and findCar", () => {
  const FIXTURES: Array<{ key: string; createdAt: string; values: Partial<CarInput> }> = [
    {
      key: "A",
      createdAt: "2026-01-03T00:00:00.000Z",
      values: {
        name: "BMW M4 Competition",
        brand: "bmw",
        type: "coupe",
        price: 120_000,
        featured: true,
        image: "/images/bmw-m4.webp",
        description: "کوپه اسپرت",
        specs: { "قدرت موتور": "۵۰۳ اسب بخار" },
        features: ["نمایشگر هدآپ", "چرم مری‌لدر"],
      },
    },
    {
      key: "B",
      createdAt: "2026-01-05T00:00:00.000Z",
      values: { name: "Audi RS5", brand: "audi", price: 90_000, description: "طراحی فراری" },
    },
    {
      key: "C",
      createdAt: "2026-01-02T00:00:00.000Z",
      values: { name: "Mercedes M_4 Special", brand: "mercedes", type: "sedan", price: 95_000 },
    },
    {
      key: "D",
      createdAt: "2026-01-04T00:00:00.000Z",
      values: { name: "Mercedes M14 Special", brand: "mercedes", type: "sedan", price: 96_000 },
    },
    {
      key: "E",
      createdAt: "2026-01-01T00:00:00.000Z",
      values: { name: "Audi 100% Electric", brand: "audi", type: "sedan", featured: true },
    },
    {
      key: "F",
      createdAt: "2026-01-06T00:00:00.000Z",
      values: { name: "Audi 1000 Electric", brand: "audi", type: "sedan" },
    },
    {
      key: "G",
      createdAt: "2026-01-07T00:00:00.000Z",
      values: { name: "Porsche 911\\Turbo", brand: "porsche" },
    },
    {
      key: "H",
      createdAt: "2026-01-07T00:00:00.000Z",
      values: { name: "Porsche 911Turbo", brand: "porsche" },
    },
    {
      key: "I",
      createdAt: "2025-12-31T00:00:00.000Z",
      values: { name: "Range Rover Autobiography", brand: "landrover", type: "suv" },
    },
  ];

  async function openFixtureDb() {
    const context = await openAt(tempFile("list"));
    for (const seeded of SEED_CARS) context.repo.removeCar(seeded.slug);
    const slugsByKey: Record<string, string> = {};
    for (const fixture of FIXTURES) {
      const car = context.repo.createCar(input({ ...fixture.values, name: fixture.values.name as string }));
      slugsByKey[fixture.key] = car.slug;
      context.db.prepare("UPDATE cars SET created_at = ? WHERE slug = ?").run(fixture.createdAt, car.slug);
    }
    return { ...context, slugsByKey };
  }

  it("orders by featured first, then newest, then slug", async () => {
    const { repo } = await openFixtureDb();
    const list = repo.listCars({ q: "", limit: 200, offset: 0 });
    expect(list.total).toBe(FIXTURES.length);
    expect(list.items.map((car: Car) => car.slug)).toEqual([
      "bmw-m4-competition",
      "audi-100-electric",
      "porsche-911-turbo",
      "porsche-911turbo",
      "audi-1000-electric",
      "audi-rs5",
      "mercedes-m14-special",
      "mercedes-m-4-special",
      "range-rover-autobiography",
    ]);
  });

  it("searches names case-insensitively, including Latin text inside Persian queries", async () => {
    const { repo } = await openFixtureDb();
    const slugs = (q: string) => repo.listCars({ q, limit: 200, offset: 0 }).items.map((car: Car) => car.slug);
    expect(slugs("m4")).toEqual(["bmw-m4-competition"]);
    expect(slugs("BMW")).toEqual(["bmw-m4-competition"]);
    expect(slugs("rs5")).toEqual(["audi-rs5"]);
    expect(slugs("autobiography")).toEqual(["range-rover-autobiography"]);
  });

  it("searches the brand column", async () => {
    const { repo } = await openFixtureDb();
    const slugs = (q: string) => repo.listCars({ q, limit: 200, offset: 0 }).items.map((car: Car) => car.slug);
    expect(slugs("landrover")).toEqual(["range-rover-autobiography"]);
    expect(slugs("porsche")).toEqual(["porsche-911-turbo", "porsche-911turbo"]);
  });

  it("matches Persian descriptions once the query goes through parseCarQuery normalisation", async () => {
    const { repo } = await openFixtureDb();
    const slugs = (raw: string) =>
      repo
        .listCars({ ...parseCarQuery(new URLSearchParams({ q: raw })), limit: 200 })
        .items.map((car: Car) => car.slug);
    expect(slugs("فراري")).toEqual(["audi-rs5"]);
    expect(slugs("فراری")).toEqual(["audi-rs5"]);
    expect(slugs("  طراحی   فراری ")).toEqual(["audi-rs5"]);
    expect(repo.listCars({ q: "فراري", limit: 200, offset: 0 }).total).toBe(0);
  });

  it("treats underscore, percent and backslash as literal characters", async () => {
    const { repo } = await openFixtureDb();
    const slugs = (q: string) => repo.listCars({ q, limit: 200, offset: 0 }).items.map((car: Car) => car.slug);
    expect(slugs("m_4")).toEqual(["mercedes-m-4-special"]);
    expect(slugs("100%")).toEqual(["audi-100-electric"]);
    expect(slugs("911\\turbo")).toEqual(["porsche-911-turbo"]);
  });

  it("returns an empty result when nothing matches", async () => {
    const { repo } = await openFixtureDb();
    expect(repo.listCars({ q: "zzz-no-such-car", limit: 60, offset: 0 })).toEqual({
      items: [],
      total: 0,
      limit: 60,
      offset: 0,
    });
  });

  it("paginates while reporting the full total", async () => {
    const { repo } = await openFixtureDb();
    const slugs = (limit: number, offset: number) =>
      repo.listCars({ q: "", limit, offset });
    const first = slugs(3, 0);
    expect(first).toMatchObject({ total: 9, limit: 3, offset: 0 });
    expect(first.items.map((car: Car) => car.slug)).toEqual([
      "bmw-m4-competition",
      "audi-100-electric",
      "porsche-911-turbo",
    ]);
    const second = slugs(3, 3);
    expect(second.total).toBe(9);
    expect(second.items.map((car: Car) => car.slug)).toEqual([
      "porsche-911turbo",
      "audi-1000-electric",
      "audi-rs5",
    ]);
    const last = slugs(2, 7);
    expect(last.items.map((car: Car) => car.slug)).toEqual([
      "mercedes-m-4-special",
      "range-rover-autobiography",
    ]);
    const beyond = slugs(5, 50);
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(9);
  });

  it("paginates a filtered result and counts only matches", async () => {
    const { repo } = await openFixtureDb();
    const page = repo.listCars({ q: "audi", limit: 2, offset: 1 });
    expect(page.total).toBe(3);
    expect(page.items).toHaveLength(2);
    expect(page.items.map((car: Car) => car.slug)).toEqual([
      "audi-1000-electric",
      "audi-rs5",
    ]);
  });

  it("findCar returns the stored car with parsed JSON columns and defaults applied", async () => {
    const { repo } = await openFixtureDb();
    expect(repo.findCar("bmw-m4-competition")).toEqual({
      slug: "bmw-m4-competition",
      name: "BMW M4 Competition",
      brand: "bmw",
      type: "coupe",
      price: 120_000,
      discount: 0,
      featured: true,
      image: "/images/bmw-m4.webp",
      description: "کوپه اسپرت",
      specs: { "قدرت موتور": "۵۰۳ اسب بخار" },
      features: ["نمایشگر هدآپ", "چرم مری‌لدر"],
    });
  });

  it("findCar returns null for missing or malformed slugs", async () => {
    const { repo } = await openFixtureDb();
    for (const slug of [
      "no-such-car",
      "BMW-M4-COMPETITION",
      "../bmw-m4-competition",
      "bmw-m4-competition' OR 1=1 --",
      "bmw m4",
      "",
      "a".repeat(81),
    ]) {
      expect(repo.findCar(slug)).toBeNull();
    }
  });
});

const UPLOADED = "/media/cars/123e4567-e89b-12d3-a456-426614174000.webp";

describe("createCar", () => {
  it("creates a car with defaults and fills the placeholder image", async () => {
    const { repo } = await openAt(tempFile("create"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    const car = repo.createCar(input({ name: "BMW M4" }));
    expect(car).toEqual({
      slug: "bmw-m4",
      name: "BMW M4",
      brand: "bmw",
      type: "coupe",
      price: 120_000,
      discount: 0,
      featured: false,
      image: DEFAULT_CAR_IMAGE,
      description: "",
      specs: {},
      features: [],
    });
    expect(repo.findCar("bmw-m4")).toEqual(car);
  });

  it("persists every editable field", async () => {
    const { repo } = await openAt(tempFile("create-full"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    const car = repo.createCar(
      input({
        name: "Ferrari 488 GTB",
        brand: "ferrari",
        type: "suv",
        price: 220_000,
        discount: 10,
        featured: true,
        image: UPLOADED,
        description: "توضیح",
        specs: { گیربکس: "۷ سرعته" },
        features: ["لانچ کنترل", "فیبر کربن"],
      }),
    );
    expect(car).toEqual({
      slug: "ferrari-488-gtb",
      name: "Ferrari 488 GTB",
      brand: "ferrari",
      type: "suv",
      price: 220_000,
      discount: 10,
      featured: true,
      image: UPLOADED,
      description: "توضیح",
      specs: { گیربکس: "۷ سرعته" },
      features: ["لانچ کنترل", "فیبر کربن"],
    });
    expect(repo.findCar("ferrari-488-gtb")).toEqual(car);
  });

  it("suffixes duplicate slugs with -2, -3 and so on", async () => {
    const { repo } = await openAt(tempFile("create-dupes"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    expect(repo.createCar(input({ name: "BMW M4" })).slug).toBe("bmw-m4");
    expect(repo.createCar(input({ name: "BMW M4" })).slug).toBe("bmw-m4-2");
    expect(repo.createCar(input({ name: "BMW  M4!" })).slug).toBe("bmw-m4-3");
    expect(repo.createCar(input({ name: " bmw m4 " })).slug).toBe("bmw-m4-4");
    expect(repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(4);
    for (const slug of ["bmw-m4", "bmw-m4-2", "bmw-m4-3", "bmw-m4-4"]) {
      expect(repo.findCar(slug)?.slug).toBe(slug);
    }
  });

  it("avoids collisions with the seeded slugs", async () => {
    const { repo } = await openAt(tempFile("create-seeded"));
    const car = repo.createCar(input({ name: "Ferrari 488 GTB", brand: "ferrari" }));
    expect(car.slug).toBe("ferrari-488-gtb");
    const duplicate = repo.createCar(input({ name: "Ferrari 488", brand: "ferrari" }));
    expect(duplicate.slug).toBe("ferrari-488-2");
    expect(repo.findCar("ferrari-488")?.name).toBe(SEED_CARS[1].name);
    expect(repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(5);
  });

  it("generates distinct slugs for names with no Latin characters", async () => {
    const { repo } = await openAt(tempFile("create-persian"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    const first = repo.createCar(input({ name: "بی ام و" }));
    const second = repo.createCar(input({ name: "مرسدس بنز" }));
    expect(first.slug).toMatch(/^car-\d+(?:-\d+)?$/);
    expect(second.slug).toMatch(/^car-\d+(?:-\d+)?$/);
    expect(first.slug).not.toBe(second.slug);
    expect(repo.findCar(first.slug)?.name).toBe("بی ام و");
    expect(repo.findCar(second.slug)?.name).toBe("مرسدس بنز");
  });

  it("truncates long slug roots to seventy-two characters", async () => {
    const { repo } = await openAt(tempFile("create-long"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    const name = "a".repeat(80);
    const first = repo.createCar(input({ name }));
    const second = repo.createCar(input({ name }));
    expect(first.slug).toBe("a".repeat(72));
    expect(second.slug).toBe(`${"a".repeat(72)}-2`);
    expect(repo.findCar(second.slug)?.name).toBe(name);
  });
});

describe("replaceCar", () => {
  it("replaces editable fields, keeps the slug and creation time, and bumps updated_at", async () => {
    const { db, repo } = await openAt(tempFile("replace"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    const created = repo.createCar(input({ name: "BMW M4" }));
    expect(created.slug).toBe("bmw-m4");
    db.prepare("UPDATE cars SET created_at = ?, updated_at = ? WHERE slug = ?").run(
      "2020-01-01T00:00:00.000Z",
      "2020-01-02T00:00:00.000Z",
      "bmw-m4",
    );

    const replaced = repo.replaceCar(
      "bmw-m4",
      input({
        name: "Ferrari 488",
        brand: "ferrari",
        type: "coupe",
        price: 220_000,
        discount: 10,
        featured: true,
        image: UPLOADED,
        description: "توضیح تازه",
        specs: { گیربکس: "۷ سرعته" },
        features: ["لانچ کنترل"],
      }),
    );
    expect(replaced).toEqual({
      slug: "bmw-m4",
      name: "Ferrari 488",
      brand: "ferrari",
      type: "coupe",
      price: 220_000,
      discount: 10,
      featured: true,
      image: UPLOADED,
      description: "توضیح تازه",
      specs: { گیربکس: "۷ سرعته" },
      features: ["لانچ کنترل"],
    });
    expect(repo.findCar("bmw-m4")).toEqual(replaced);
    expect(repo.findCar("ferrari-488")).toBeNull();

    const row = db.prepare("SELECT created_at, updated_at FROM cars WHERE slug = ?").get("bmw-m4") as {
      created_at: string;
      updated_at: string;
    };
    expect(row.created_at).toBe("2020-01-01T00:00:00.000Z");
    expect(row.updated_at).not.toBe("2020-01-02T00:00:00.000Z");
    expect(row.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Date.parse(row.updated_at)).toBeGreaterThan(Date.parse("2020-01-02T00:00:00.000Z"));
    expect(repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(1);
  });

  it("resets cleared optional fields to their defaults", async () => {
    const { repo } = await openAt(tempFile("replace-clear"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    repo.createCar(input({ name: "BMW M4", image: UPLOADED, description: "توضیح", specs: { a: "b" }, features: ["x"] }));
    const replaced = repo.replaceCar("bmw-m4", input({ name: "BMW M4" }));
    expect(replaced).toEqual({
      slug: "bmw-m4",
      name: "BMW M4",
      brand: "bmw",
      type: "coupe",
      price: 120_000,
      discount: 0,
      featured: false,
      image: DEFAULT_CAR_IMAGE,
      description: "",
      specs: {},
      features: [],
    });
  });

  it("returns the car when the replacement carries identical data", async () => {
    const { repo } = await openAt(tempFile("replace-same"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);

    const created = repo.createCar(input({ name: "BMW M4" }));
    expect(repo.replaceCar("bmw-m4", input({ name: "BMW M4" }))).toEqual(created);
  });

  it("returns null for a missing or invalid slug", async () => {
    const { repo } = await openAt(tempFile("replace-missing"));
    expect(repo.replaceCar("missing-car", input())).toBeNull();
    expect(repo.replaceCar("Bad Slug", input())).toBeNull();
    expect(repo.replaceCar("", input())).toBeNull();
    expect(repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(3);
  });
});

describe("removeCar", () => {
  it("deletes once and reports whether anything was removed", async () => {
    const { repo } = await openAt(tempFile("remove"));
    for (const seeded of SEED_CARS) repo.removeCar(seeded.slug);
    repo.createCar(input({ name: "BMW M4" }));

    expect(repo.removeCar("bmw-m4")).toBe(true);
    expect(repo.findCar("bmw-m4")).toBeNull();
    expect(repo.removeCar("bmw-m4")).toBe(false);
    expect(repo.removeCar("never-existed")).toBe(false);
    expect(repo.removeCar("../bmw-m4")).toBe(false);
    expect(repo.removeCar("BMW-M4")).toBe(false);
    expect(repo.removeCar("")).toBe(false);
    expect(repo.listCars({ q: "", limit: 200, offset: 0 }).total).toBe(0);
  });
});

describe("restoreDefaultCars", () => {
  it("replaces the whole inventory with the seed cars", async () => {
    const { db, repo } = await openAt(tempFile("restore"));
    expect(repo.removeCar("bmw-m4")).toBe(true);
    expect(repo.replaceCar("ferrari-488", input({ name: "Changed Name", brand: "ferrari" }))).not.toBeNull();
    expect(repo.createCar(input({ name: "Custom One", brand: "audi" })).slug).toBe("custom-one");

    const restored = repo.restoreDefaultCars();
    expect(restored).toEqual(SEED_CARS);
    expect(repo.listCars({ q: "", limit: 200, offset: 0 })).toEqual({
      items: SEED_CARS,
      total: 3,
      limit: 200,
      offset: 0,
    });
    expect(repo.findCar("custom-one")).toBeNull();
    expect(repo.findCar("changed-name")).toBeNull();
    for (const seeded of SEED_CARS) {
      expect(repo.findCar(seeded.slug)).toEqual(seeded);
    }
    const row = db.prepare("SELECT created_at, updated_at FROM cars WHERE slug = ?").get("bmw-m4") as {
      created_at: string;
      updated_at: string;
    };
    expect(row.created_at).toBe(row.updated_at);
    expect(Date.parse(row.created_at)).toBeGreaterThan(Date.parse("2026-01-01T00:00:00.000Z"));
  });
});

describe("carSitemapEntries", () => {
  it("lists every car slug alphabetically with its updated_at timestamp", async () => {
    const { db, repo } = await openAt(tempFile("sitemap"));
    const raw = db.prepare("SELECT slug, updated_at FROM cars ORDER BY slug ASC").all() as Array<{
      slug: string;
      updated_at: string;
    }>;
    expect(repo.carSitemapEntries()).toEqual(
      raw.map((row) => ({ slug: row.slug, updatedAt: row.updated_at })),
    );
    expect(repo.carSitemapEntries().map((entry: { slug: string }) => entry.slug)).toEqual([
      "bmw-m4",
      "ferrari-488",
      "mercedes-amg-gt",
    ]);
    for (const entry of repo.carSitemapEntries()) {
      expect(Object.keys(entry).sort()).toEqual(["slug", "updatedAt"]);
    }
  });

  it("reflects edits, additions and an empty inventory", async () => {
    const { db, repo } = await openAt(tempFile("sitemap-live"));
    db.prepare("UPDATE cars SET updated_at = ? WHERE slug = ?").run(
      "2020-01-01T00:00:00.000Z",
      "bmw-m4",
    );
    expect(repo.carSitemapEntries()[0].updatedAt).toBe("2020-01-01T00:00:00.000Z");

    repo.replaceCar("bmw-m4", input({ name: "BMW M4 Competition", brand: "bmw" }));
    const row = db.prepare("SELECT updated_at FROM cars WHERE slug = ?").get("bmw-m4") as {
      updated_at: string;
    };
    expect(repo.carSitemapEntries()[0].updatedAt).toBe(row.updated_at);
    expect(repo.carSitemapEntries()[0].updatedAt).not.toBe("2020-01-01T00:00:00.000Z");

    for (const seeded of SEED_CARS) expect(repo.removeCar(seeded.slug)).toBe(true);
    expect(repo.carSitemapEntries()).toEqual([]);

    const added = repo.createCar(input({ name: "Audi RS5", brand: "audi" }));
    expect(repo.carSitemapEntries()).toEqual([
      { slug: added.slug, updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) },
    ]);
  });
});
