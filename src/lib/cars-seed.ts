import type { DatabaseSync } from "node:sqlite";
import { SEED_CARS } from "./cars";
import { imageOrDefault, serializeCar } from "./cars-schema";

const SEED_MARKER = "cars_seeded_at";

/**
 * Inventory starts as the three showroom cars so the public pages are never
 * empty. It runs once per database: the marker stops a deleted inventory from
 * coming back after a restart (the admin's "restore defaults" does that on
 * purpose). Existing databases get the table and the seed on first boot.
 */
export function seedCarsIfEmpty(db: DatabaseSync): void {
  const marker = db.prepare("SELECT value FROM app_meta WHERE key = ?").get(SEED_MARKER) as
    | { value: string }
    | undefined;
  if (marker) return;

  const count = (db.prepare("SELECT COUNT(*) AS total FROM cars").get() as { total: number }).total;

  if (count === 0) {
    const insert = db.prepare(
      `INSERT OR IGNORE INTO cars
         (slug, name, brand, body_type, price, discount, featured, image, description,
          specs_json, features_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const now = new Date().toISOString();
    db.exec("BEGIN");
    try {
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
  }

  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)").run(
    SEED_MARKER,
    new Date().toISOString(),
  );
}
