import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { CAR_IMAGE_FILE_PATTERN } from "./car-upload";

/**
 * Uploaded photos are written outside `public/` and streamed back by
 * /media/cars/<name> (long cache, immutable names). `data/` is gitignored,
 * so database backups and uploads travel together.
 */
export const UPLOAD_ROOT =
  process.env.UPLOAD_DIR?.trim() || path.join(process.cwd(), "data", "uploads");

const CAR_DIR = path.join(UPLOAD_ROOT, "cars");

/** Returns the generated file name; the caller builds `/media/cars/<name>`. */
export async function writeCarImage(bytes: Uint8Array, extension: string): Promise<string> {
  await fs.mkdir(CAR_DIR, { recursive: true });
  const name = `${crypto.randomUUID()}.${extension}`;
  await fs.writeFile(path.join(CAR_DIR, name), bytes, { mode: 0o600 });
  return name;
}

/** Only used with a name already checked against CAR_IMAGE_FILE_PATTERN. */
export function carImageFilePath(name: string): string {
  return path.join(CAR_DIR, name);
}

export async function removeCarImage(name: string): Promise<void> {
  if (!CAR_IMAGE_FILE_PATTERN.test(name)) return;
  try {
    await fs.unlink(carImageFilePath(name));
  } catch {
    // Already gone or unreadable: deleting the row is what matters.
  }
}
