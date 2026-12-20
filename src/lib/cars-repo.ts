import { getDb } from "./db";
import type { Car } from "./cars";
import { SEED_CARS } from "./cars";
import {
  carSlugSchema,
  imageOrDefault,
  likePattern,
  rowToCar,
  serializeCar,
  type CarInput,
  type CarQuery,
  type CarRow,
} from "./cars-schema";
import { slugify } from "./utils";

/**
 * All SQL for the `cars` table lives here (decision 9: one repository module
 * per table so a future move touches as few files as possible). Values are
 * always bound; the only string built into SQL is the fixed WHERE clause.
 */

const COLUMNS = `slug, name, brand, body_type, price, discount, featured, image, description,
                 specs_json, features_json, created_at, updated_at`;

const SEARCH = `(name LIKE ? ESCAPE '\\' OR brand LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\'
                 OR description LIKE ? ESCAPE '\\')`;

export class SlugConflictError extends Error {
  constructor(slug: string) {
    super(`slug already exists: ${slug}`);
    this.name = "SlugConflictError";
  }
}

export type CarListResult = { items: Car[]; total: number; limit: number; offset: number };

export function listCars(query: CarQuery): CarListResult {
  const db = getDb();
  const where = query.q ? ` WHERE ${SEARCH}` : "";
  const args = query.q ? Array<string>(4).fill(likePattern(query.q)) : [];

  const total = (
    db.prepare(`SELECT COUNT(*) AS total FROM cars${where}`).get(...args) as { total: number }
  ).total;

  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM cars${where}
        ORDER BY featured DESC, created_at DESC, slug ASC
        LIMIT ? OFFSET ?`,
    )
    .all(...args, query.limit, query.offset) as CarRow[];

  return { items: rows.map(rowToCar), total, limit: query.limit, offset: query.offset };
}

export function findCar(slug: string): Car | null {
  if (!carSlugSchema.safeParse(slug).success) return null;
  const row = getDb().prepare(`SELECT ${COLUMNS} FROM cars WHERE slug = ?`).get(slug) as
    | CarRow
    | undefined;
  return row ? rowToCar(row) : null;
}

export function carSitemapEntries(): Array<{ slug: string; updatedAt: string }> {
  const rows = getDb()
    .prepare("SELECT slug, updated_at FROM cars ORDER BY slug ASC")
    .all() as Array<{ slug: string; updated_at: string }>;
  return rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
}

function uniqueSlug(base: string): string {
  const db = getDb();
  const exists = db.prepare("SELECT 1 FROM cars WHERE slug = ?");
  const root = slugify(base).slice(0, 72);
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const candidate = attempt === 1 ? root : `${root}-${attempt}`;
    if (!exists.get(candidate)) return candidate;
  }
  throw new SlugConflictError(root);
}

function insertCar(slug: string, input: CarInput, now: string): void {
  const { specsJson, featuresJson } = serializeCar(input);
  getDb()
    .prepare(
      `INSERT INTO cars
         (slug, name, brand, body_type, price, discount, featured, image, description,
          specs_json, features_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      slug,
      input.name,
      input.brand,
      input.type,
      input.price,
      input.discount,
      input.featured ? 1 : 0,
      imageOrDefault(input.image),
      input.description,
      specsJson,
      featuresJson,
      now,
      now,
    );
}

export function createCar(input: CarInput): Car {
  const slug = uniqueSlug(input.name);
  insertCar(slug, input, new Date().toISOString());
  const car = findCar(slug);
  if (!car) throw new Error("inserted car could not be read back");
  return car;
}

/** Full replacement of the editable fields; the slug (and the URL) never changes. */
export function replaceCar(slug: string, input: CarInput): Car | null {
  const { specsJson, featuresJson } = serializeCar(input);
  const result = getDb()
    .prepare(
      `UPDATE cars
          SET name = ?, brand = ?, body_type = ?, price = ?, discount = ?, featured = ?,
              image = ?, description = ?, specs_json = ?, features_json = ?, updated_at = ?
        WHERE slug = ?`,
    )
    .run(
      input.name,
      input.brand,
      input.type,
      input.price,
      input.discount,
      input.featured ? 1 : 0,
      imageOrDefault(input.image),
      input.description,
      specsJson,
      featuresJson,
      new Date().toISOString(),
      slug,
    );
  if (result.changes === 0) return null;
  return findCar(slug);
}

export function removeCar(slug: string): boolean {
  if (!carSlugSchema.safeParse(slug).success) return false;
  return getDb().prepare("DELETE FROM cars WHERE slug = ?").run(slug).changes > 0;
}

/** Uploaded photos are shared by path; only the last row using one may delete it. */
export function isImageReferenced(image: string): boolean {
  return Boolean(getDb().prepare("SELECT 1 FROM cars WHERE image = ? LIMIT 1").get(image));
}

/** The admin's "restore samples" action: replaces the whole inventory with the seeds. */
export function restoreDefaultCars(): Car[] {
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO cars
       (slug, name, brand, body_type, price, discount, featured, image, description,
        specs_json, features_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM cars");
    for (const car of SEED_CARS) {
      const { specsJson, featuresJson } = serializeCar(car);
      insert.run(
        car.slug,
        car.name,
        car.brand,
        car.type,
        car.price,
        car.discount,
        car.featured ? 1 : 0,
        imageOrDefault(car.image),
        car.description,
        specsJson,
        featuresJson,
        now,
        now,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return listCars({ q: "", limit: 200, offset: 0 }).items;
}
