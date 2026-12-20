import { describe, expect, it } from "vitest";
import {
  CAR_IMAGE_CONTENT_TYPES,
  CAR_IMAGE_EXTENSIONS,
  CAR_IMAGE_FILE_PATTERN,
  carImageKindFromFile,
  detectCarImageKind,
  MAX_CAR_IMAGE_BYTES,
  stripImageMetadata,
  type CarImageKind,
} from "../car-upload";

function enc(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let cursor = 0;
  for (const part of parts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

function u16be(value: number): Uint8Array {
  return Uint8Array.from([(value >> 8) & 0xff, value & 0xff]);
}

function u32be(value: number): Uint8Array {
  return Uint8Array.from([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

function u32le(value: number): Uint8Array {
  return Uint8Array.from([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);
}

function readU32le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function text(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SOI = Uint8Array.from([0xff, 0xd8]);
const EOI = Uint8Array.from([0xff, 0xd9]);

function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const length = payload.length + 2;
  return concat(Uint8Array.from([0xff, marker]), u16be(length), payload);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  return concat(u32be(data.length), enc(type), data, Uint8Array.from([0xde, 0xad, 0xbe, 0xef]));
}

function pngChunkTypes(bytes: Uint8Array): string[] {
  const types: string[] = [];
  let index = PNG_SIGNATURE.length;
  while (index + 12 <= bytes.length) {
    const length = ((bytes[index] << 24) | (bytes[index + 1] << 16) | (bytes[index + 2] << 8) | bytes[index + 3]) >>> 0;
    types.push(text(bytes.subarray(index + 4, index + 8)));
    index += 12 + length;
  }
  return types;
}

function riffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  return concat(enc(fourcc), u32le(data.length), data, new Uint8Array(data.length % 2));
}

function riffWebp(...chunks: Uint8Array[]): Uint8Array {
  const body = concat(enc("WEBP"), ...chunks);
  return concat(enc("RIFF"), u32le(body.length), body);
}

const APP0_JFIF = jpegSegment(0xe0, enc("JFIF\0\x01\x02"));
const APP1_EXIF = jpegSegment(0xe1, enc("Exif\0\0MM\0*GPS-SECRET"));
const APP1_XMP = jpegSegment(0xe1, enc("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>SECRET</x:xmpmeta>"));
const APP2_ICC = jpegSegment(0xe2, enc("ICC_PROFILE\0SECRET"));
const APP14_ADOBE = jpegSegment(0xee, enc("Adobe\0\x64\0\0\0\0"));
const DQT = jpegSegment(0xdb, Uint8Array.from([0x00, 0x01, 0x02, 0x03]));
const SOF0 = jpegSegment(0xc0, Uint8Array.from([0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]));
const SOS = jpegSegment(0xda, Uint8Array.from([0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]));
const ENTROPY = Uint8Array.from([0x12, 0x34, 0xff, 0x00, 0x56]);

const JPEG_WITH_METADATA = concat(
  SOI,
  APP0_JFIF,
  APP1_EXIF,
  APP1_XMP,
  APP2_ICC,
  APP14_ADOBE,
  DQT,
  SOF0,
  SOS,
  ENTROPY,
  EOI,
);
const JPEG_EXPECTED = concat(SOI, APP0_JFIF, APP14_ADOBE, DQT, SOF0, SOS, ENTROPY, EOI);

const IHDR = pngChunk("IHDR", Uint8Array.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]));
const IDAT = pngChunk("IDAT", Uint8Array.from([0x78, 0x9c, 0x03, 0x00]));
const IEND = pngChunk("IEND", new Uint8Array(0));
const PNG_WITH_METADATA = concat(
  PNG_SIGNATURE,
  IHDR,
  pngChunk("tEXt", enc("Comment\0SECRET-TEXT")),
  pngChunk("zTXt", enc("Comment\0\0SECRET-ZTXT")),
  pngChunk("iTXt", enc("XML:com.adobe.xmp\0\0\0\0\0SECRET-ITXT")),
  pngChunk("eXIf", enc("MM\0*GPS-SECRET")),
  pngChunk("tIME", Uint8Array.from([0x07, 0xea, 12, 16, 0, 0, 0])),
  IDAT,
  IEND,
);
const PNG_EXPECTED = concat(PNG_SIGNATURE, IHDR, IDAT, IEND);

const VP8X = riffChunk("VP8X", Uint8Array.from([0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
const VP8 = riffChunk("VP8 ", Uint8Array.from([0x01, 0x02, 0x03, 0x04, 0x05]));
const EXIF_CHUNK = riffChunk("EXIF", enc("GPS=1;SECRET!"));
const XMP_CHUNK = riffChunk("XMP ", enc("<x:xmpmeta>SECRET</x:xmpmeta>"));
const WEBP_WITH_METADATA = riffWebp(VP8X, EXIF_CHUNK, XMP_CHUNK, VP8);

describe("constants", () => {
  it("maps each kind to its content type, extension and a five megabyte limit", () => {
    expect(CAR_IMAGE_CONTENT_TYPES).toEqual({
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
    });
    expect(CAR_IMAGE_EXTENSIONS).toEqual({ jpeg: "jpg", png: "png", webp: "webp" });
    expect(MAX_CAR_IMAGE_BYTES).toBe(5 * 1024 * 1024);
  });

  it("accepts only server-generated uuid file names", () => {
    expect(CAR_IMAGE_FILE_PATTERN.test("123e4567-e89b-12d3-a456-426614174000.jpg")).toBe(true);
    expect(CAR_IMAGE_FILE_PATTERN.test("123e4567-e89b-12d3-a456-426614174000.png")).toBe(true);
    expect(CAR_IMAGE_FILE_PATTERN.test("123e4567-e89b-12d3-a456-426614174000.webp")).toBe(true);
    for (const name of [
      "123E4567-e89b-12d3-a456-426614174000.jpg",
      "123e4567-e89b-12d3-a456-426614174000.jpeg",
      "123e4567-e89b-12d3-a456-426614174000.gif",
      "../123e4567-e89b-12d3-a456-426614174000.jpg",
      "photo.jpg",
    ]) {
      expect(CAR_IMAGE_FILE_PATTERN.test(name)).toBe(false);
    }
  });
});

describe("detectCarImageKind", () => {
  it("detects JPEG, PNG and WebP from magic bytes alone", () => {
    expect(detectCarImageKind(concat(Uint8Array.from([0xff, 0xd8, 0xff]), new Uint8Array(9)))).toBe("jpeg");
    expect(detectCarImageKind(concat(PNG_SIGNATURE, new Uint8Array(4)))).toBe("png");
    expect(detectCarImageKind(riffWebp(riffChunk("VP8 ", Uint8Array.from([1, 2, 3]))))).toBe("webp");
    expect(detectCarImageKind(JPEG_WITH_METADATA)).toBe("jpeg");
    expect(detectCarImageKind(PNG_WITH_METADATA)).toBe("png");
    expect(detectCarImageKind(WEBP_WITH_METADATA)).toBe("webp");
  });

  it("returns null for text, GIF, RIFF non-WebP and short inputs", () => {
    expect(detectCarImageKind(enc("hello world!"))).toBeNull();
    expect(detectCarImageKind(enc("GIF89a\x01\x00\x01\x00\x00\x00"))).toBeNull();
    expect(detectCarImageKind(concat(enc("RIFF"), u32le(4), enc("WAVE")))).toBeNull();
    expect(detectCarImageKind(new Uint8Array(0))).toBeNull();
    expect(detectCarImageKind(Uint8Array.from([0xff, 0xd8, 0xff]))).toBeNull();
    expect(detectCarImageKind(concat(PNG_SIGNATURE, new Uint8Array(3)))).toBeNull();
    expect(detectCarImageKind(concat(enc("RIFF"), u32le(0), enc("WEB")))).toBeNull();
    expect(detectCarImageKind(concat(new Uint8Array(2), Uint8Array.from([0xff, 0xd8, 0xff]), new Uint8Array(9)))).toBeNull();
  });
});

describe("carImageKindFromFile", () => {
  it("maps file extensions case-insensitively", () => {
    expect(carImageKindFromFile("photo.jpg")).toBe("jpeg");
    expect(carImageKindFromFile("photo.JPEG")).toBe("jpeg");
    expect(carImageKindFromFile("photo.JPG")).toBe("jpeg");
    expect(carImageKindFromFile("photo.png")).toBe("png");
    expect(carImageKindFromFile("archive.front.webp")).toBe("webp");
  });

  it("returns null for other extensions and missing ones", () => {
    for (const name of ["photo.gif", "photo.svg", "photo.jpeg.png.exe", "photo", ""]) {
      expect(carImageKindFromFile(name)).toBeNull();
    }
  });
});

describe("stripImageMetadata on JPEG", () => {
  it("keeps JFIF and Adobe blocks, drops EXIF, XMP and other APPn, and keeps the scan data", () => {
    const stripped = stripImageMetadata(JPEG_WITH_METADATA, "jpeg");
    expect(Array.from(stripped)).toEqual(Array.from(JPEG_EXPECTED));
    expect(stripped.length).toBeLessThan(JPEG_WITH_METADATA.length);
    const output = text(stripped);
    expect(output).toContain("JFIF");
    expect(output).toContain("Adobe");
    expect(output).not.toContain("Exif");
    expect(output).not.toContain("xmpmeta");
    expect(output).not.toContain("ICC_PROFILE");
    expect(Array.from(stripped.subarray(-ENTROPY.length - 2))).toEqual(Array.from(concat(ENTROPY, EOI)));
    expect(detectCarImageKind(stripped)).toBe("jpeg");
  });

  it("returns a clean JPEG unchanged", () => {
    const clean = concat(SOI, DQT, SOS, ENTROPY, EOI);
    expect(Array.from(stripImageMetadata(clean, "jpeg"))).toEqual(Array.from(clean));
  });

  it("keeps restart markers that appear before the scan", () => {
    const withRestart = concat(SOI, Uint8Array.from([0xff, 0xd0]), DQT, SOS, ENTROPY, EOI);
    expect(Array.from(stripImageMetadata(withRestart, "jpeg"))).toEqual(Array.from(withRestart));
  });

  it("throws on empty, corrupt or truncated input", () => {
    expect(() => stripImageMetadata(new Uint8Array(0), "jpeg")).toThrow("invalid jpeg");
    expect(() => stripImageMetadata(Uint8Array.from([0xff, 0xd8]), "jpeg")).toThrow("invalid jpeg");
    expect(() => stripImageMetadata(Uint8Array.from([0x00, 0xd8, 0xff, 0xe0]), "jpeg")).toThrow(
      "invalid jpeg",
    );
    expect(() => stripImageMetadata(concat(SOI, Uint8Array.from([0x00, 0x00, 0x00, 0x00])), "jpeg")).toThrow(
      "invalid jpeg marker",
    );
    expect(() => stripImageMetadata(concat(SOI, Uint8Array.from([0xff, 0xe0, 0x00, 0x01, 0x00])), "jpeg")).toThrow(
      "invalid jpeg segment",
    );
    expect(() => stripImageMetadata(concat(SOI, Uint8Array.from([0xff, 0xe1, 0x00, 0x10, 0x00, 0x00])), "jpeg")).toThrow(
      "invalid jpeg segment",
    );
    expect(() => stripImageMetadata(concat(SOI, DQT, Uint8Array.from([0xff])), "jpeg")).toThrow(
      "truncated jpeg",
    );
  });

  it("throws when the bytes are not a JPEG", () => {
    expect(() => stripImageMetadata(PNG_WITH_METADATA, "jpeg")).toThrow("invalid jpeg");
  });
});

describe("stripImageMetadata on PNG", () => {
  it("keeps only the pixel chunks and drops every text, time and EXIF chunk", () => {
    const stripped = stripImageMetadata(PNG_WITH_METADATA, "png");
    expect(Array.from(stripped)).toEqual(Array.from(PNG_EXPECTED));
    expect(pngChunkTypes(stripped)).toEqual(["IHDR", "IDAT", "IEND"]);
    const output = text(stripped);
    expect(output).not.toContain("SECRET");
    expect(output).not.toContain("tEXt");
    expect(output).not.toContain("tIME");
    expect(detectCarImageKind(stripped)).toBe("png");
  });

  it("returns a clean PNG unchanged", () => {
    const clean = concat(PNG_SIGNATURE, IHDR, IDAT, IEND);
    expect(Array.from(stripImageMetadata(clean, "png"))).toEqual(Array.from(clean));
  });

  it("throws on an empty or wrongly signed input", () => {
    expect(() => stripImageMetadata(new Uint8Array(0), "png")).toThrow("invalid png");
    expect(() => stripImageMetadata(concat(new Uint8Array(4), PNG_SIGNATURE), "png")).toThrow("invalid png");
  });

  it("throws on a chunk that overruns the input", () => {
    const truncatedChunk = concat(PNG_SIGNATURE, u32be(500), enc("IHDR"), new Uint8Array(12));
    expect(() => stripImageMetadata(truncatedChunk, "png")).toThrow("invalid png chunk");
  });

  it("throws when IEND is missing or bytes follow it", () => {
    expect(() => stripImageMetadata(concat(PNG_SIGNATURE, IHDR), "png")).toThrow("truncated png");
    expect(() => stripImageMetadata(PNG_SIGNATURE, "png")).toThrow("truncated png");
    expect(() => stripImageMetadata(concat(PNG_SIGNATURE, IHDR, IDAT, IEND, new Uint8Array(4)), "png")).toThrow(
      "truncated png",
    );
  });

  it("throws when the bytes are not a PNG", () => {
    expect(() => stripImageMetadata(JPEG_WITH_METADATA, "png")).toThrow("invalid png");
  });
});

describe("stripImageMetadata on WebP", () => {
  it("drops EXIF and XMP chunks, pads kept chunks and rewrites the RIFF size", () => {
    const stripped = stripImageMetadata(WEBP_WITH_METADATA, "webp");
    const expected = riffWebp(VP8X, VP8);
    expect(Array.from(stripped)).toEqual(Array.from(expected));
    expect(text(stripped.subarray(0, 4))).toBe("RIFF");
    expect(text(stripped.subarray(8, 12))).toBe("WEBP");
    expect(readU32le(stripped, 4)).toBe(stripped.length - 8);
    expect(readU32le(stripped, 4)).toBeLessThan(WEBP_WITH_METADATA.length - 8);
    const output = text(stripped);
    expect(output).toContain("VP8X");
    expect(output).toContain("VP8 ");
    expect(output).not.toContain("EXIF");
    expect(output).not.toContain("XMP ");
    expect(output).not.toContain("SECRET");
    expect(detectCarImageKind(stripped)).toBe("webp");
  });

  it("preserves the even padding of an odd-sized kept chunk", () => {
    const stripped = stripImageMetadata(WEBP_WITH_METADATA, "webp");
    expect(stripped.length).toBe(12 + (8 + 10) + (8 + 5 + 1));
    const vp8Offset = 12 + 8 + 10;
    expect(text(stripped.subarray(vp8Offset, vp8Offset + 4))).toBe("VP8 ");
    expect(readU32le(stripped, vp8Offset + 4)).toBe(5);
    expect(stripped[vp8Offset + 13]).toBe(0);
  });

  it("returns a clean WebP unchanged", () => {
    const clean = riffWebp(riffChunk("VP8 ", Uint8Array.from([1, 2, 3])));
    expect(Array.from(stripImageMetadata(clean, "webp"))).toEqual(Array.from(clean));
  });

  it("throws on empty, non-WebP and bad chunk inputs", () => {
    expect(() => stripImageMetadata(new Uint8Array(0), "webp")).toThrow("invalid webp");
    expect(() => stripImageMetadata(concat(enc("RIFF"), u32le(4), enc("WAVE")), "webp")).toThrow("invalid webp");
    expect(() => stripImageMetadata(JPEG_WITH_METADATA, "webp")).toThrow("invalid webp");
    const overrun = concat(enc("RIFF"), u32le(100), enc("WEBP"), enc("VP8 "), u32le(500), Uint8Array.from([1, 2]));
    expect(() => stripImageMetadata(overrun, "webp")).toThrow("invalid webp chunk");
    const trailing = concat(riffWebp(riffChunk("VP8 ", Uint8Array.from([1, 2, 3]))), Uint8Array.from([1, 2, 3]));
    expect(() => stripImageMetadata(trailing, "webp")).toThrow("truncated webp");
  });
});

describe("stripImageMetadata dispatch", () => {
  it("routes each kind to its own parser and returns the same kind", () => {
    const cases: Array<[CarImageKind, Uint8Array]> = [
      ["jpeg", JPEG_WITH_METADATA],
      ["png", PNG_WITH_METADATA],
      ["webp", WEBP_WITH_METADATA],
    ];
    for (const [kind, bytes] of cases) {
      expect(detectCarImageKind(stripImageMetadata(bytes, kind))).toBe(kind);
    }
  });
});
