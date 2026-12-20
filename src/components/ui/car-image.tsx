import Image from "next/image";

/**
 * next/image for bundled showroom photos under /images/*. Uploaded photos
 * served by /media/cars/* are already compressed WebP/JPEG bytes streamed
 * from the database upload dir, so they bypass the optimizer with a plain
 * <img> (works the same in dev and standalone prod). Local previews
 * (data:/blob: URLs) and the SVG placeholder use a plain <img> too.
 */
export function CarImage({
  src,
  alt,
  className,
  sizes = "(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw",
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  if (
    src.startsWith("data:") ||
    src.startsWith("blob:") ||
    src.startsWith("/media/cars/") ||
    src.endsWith(".svg")
  ) {
    return (
      <img
        src={src}
        alt={alt}
        className={className}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      width={1200}
      height={800}
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}
