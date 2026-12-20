/**
 * Uploaded car photos, without a native image library: the real type comes
 * from magic bytes (never the request's Content-Type), and metadata blocks
 * (EXIF/GPS, XMP, PNG text/time chunks) are dropped before the bytes are
 * written to disk. Pure byte handling so Vitest can cover every branch.
 */

export type CarImageKind = "jpeg" | "png" | "webp";

export const MAX_CAR_IMAGE_BYTES = 5 * 1024 * 1024;

export const CAR_IMAGE_CONTENT_TYPES: Record<CarImageKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const CAR_IMAGE_EXTENSIONS: Record<CarImageKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

/** File names are generated server-side: uuid + extension from magic bytes. */
export const CAR_IMAGE_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Chunks that carry metadata rather than pixels; all are safe to drop. */
const PNG_METADATA_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

export function detectCarImageKind(bytes: Uint8Array): CarImageKind | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (PNG_SIGNATURE.every((value, index) => bytes[index] === value)) return "png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  return null;
}

export function carImageKindFromFile(name: string): CarImageKind | null {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "jpeg";
  if (extension === "png") return "png";
  if (extension === "webp") return "webp";
  return null;
}

export function stripImageMetadata(bytes: Uint8Array, kind: CarImageKind): Uint8Array {
  if (kind === "jpeg") return stripJpeg(bytes);
  if (kind === "png") return stripPng(bytes);
  return stripWebp(bytes);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let value = "";
  for (let index = start; index < start + length; index += 1) {
    value += String.fromCharCode(bytes[index] ?? 0);
  }
  return value;
}

function pushBytes(out: number[], source: Uint8Array, start: number, end = source.length): void {
  for (let index = start; index < end; index += 1) out.push(source[index]);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>>
    0
  );
}

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
  target[offset + 2] = (value >>> 16) & 0xff;
  target[offset + 3] = (value >>> 24) & 0xff;
}

/**
 * Keeps JFIF (APP0) and Adobe (APP14, needed for CMYK colour) and drops every
 * other APPn block, which is where EXIF/GPS, XMP and IPTC live. Entropy-coded
 * data after SOS is copied verbatim.
 */
function stripJpeg(input: Uint8Array): Uint8Array {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw new Error("invalid jpeg");

  const out: number[] = [0xff, 0xd8];
  let index = 2;

  while (index + 1 < input.length) {
    if (input[index] !== 0xff) throw new Error("invalid jpeg marker");
    const marker = input[index + 1];

    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(0xff, marker);
      index += 2;
      continue;
    }
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      index += 2;
      break;
    }
    if (marker === 0xda) {
      pushBytes(out, input, index);
      index = input.length;
      break;
    }

    const length = (input[index + 2] << 8) | input[index + 3];
    const end = index + 2 + length;
    if (length < 2 || end > input.length) throw new Error("invalid jpeg segment");

    const isMetadata = marker >= 0xe1 && marker <= 0xef && marker !== 0xee;
    if (!isMetadata) pushBytes(out, input, index, end);
    index = end;
  }

  if (index !== input.length) throw new Error("truncated jpeg");
  return Uint8Array.from(out);
}

function stripPng(input: Uint8Array): Uint8Array {
  if (input.length < PNG_SIGNATURE.length) throw new Error("invalid png");
  if (!PNG_SIGNATURE.every((value, index) => input[index] === value)) throw new Error("invalid png");

  const out: number[] = [...PNG_SIGNATURE];
  let index = PNG_SIGNATURE.length;
  let sawEnd = false;

  while (index + 12 <= input.length) {
    const length = readUint32BE(input, index);
    const type = ascii(input, index + 4, 4);
    const end = index + 12 + length;
    if (end > input.length) throw new Error("invalid png chunk");
    if (!PNG_METADATA_CHUNKS.has(type)) pushBytes(out, input, index, end);
    index = end;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }

  if (!sawEnd || index !== input.length) throw new Error("truncated png");
  return Uint8Array.from(out);
}

function stripWebp(input: Uint8Array): Uint8Array {
  if (input.length < 12 || ascii(input, 0, 4) !== "RIFF" || ascii(input, 8, 4) !== "WEBP") {
    throw new Error("invalid webp");
  }

  const chunks: Array<{ start: number; end: number; fourcc: string }> = [];
  let index = 12;

  while (index + 8 <= input.length) {
    const size = readUint32LE(input, index + 4);
    const end = index + 8 + size + (size % 2);
    if (end > input.length) throw new Error("invalid webp chunk");
    chunks.push({ start: index, end, fourcc: ascii(input, index, 4) });
    index = end;
  }
  if (index !== input.length) throw new Error("truncated webp");

  const kept = chunks.filter((chunk) => chunk.fourcc !== "EXIF" && chunk.fourcc !== "XMP ");
  const bodySize = kept.reduce((total, chunk) => total + (chunk.end - chunk.start), 0);
  const output = new Uint8Array(12 + bodySize);

  for (let offset = 0; offset < 4; offset += 1) output[offset] = "RIFF".charCodeAt(offset);
  for (let offset = 0; offset < 4; offset += 1) output[8 + offset] = "WEBP".charCodeAt(offset);
  writeUint32LE(output, 4, output.length - 8);

  let cursor = 12;
  for (const chunk of kept) {
    output.set(input.subarray(chunk.start, chunk.end), cursor);
    cursor += chunk.end - chunk.start;
  }

  return output;
}
