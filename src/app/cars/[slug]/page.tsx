import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CarDetails } from "@/components/details/car-details";
import { brandLabel, typeLabel } from "@/lib/cars";
import { findCar } from "@/lib/cars-repo";
import { effectivePrice } from "@/lib/format";
import { SITE } from "@/lib/site";

type PageProps = { params: Promise<{ slug: string }> };

// Inventory is edited at runtime, so a build-time render would freeze the seed cars.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const car = findCar(slug);

  if (!car) {
    return {
      title: "خودرو پیدا نشد",
      description: "این خودرو در موجودی نمایشگاه لوکس موتورز وجود ندارد.",
      robots: { index: false, follow: false },
    };
  }

  const price = effectivePrice(car.price, car.discount);
  const title = `${car.name} — ${brandLabel(car.brand)}`;
  const description = `${car.name} (${typeLabel(car.type)}) با قیمت ${price.toLocaleString(
    "fa-IR",
  )} دلار، کارشناسی ۱۵۰ نقطه‌ای و امکان تحویل VIP. ${car.description}`.slice(0, 160);

  return {
    title,
    description,
    alternates: { canonical: `/cars/${car.slug}` },
    openGraph: {
      type: "website",
      title,
      description,
      url: `/cars/${car.slug}`,
      images: [{ url: car.image, width: 1200, height: 800, alt: car.name }],
    },
    twitter: { card: "summary_large_image", title, description, images: [car.image] },
  };
}

export default async function CarPage({ params }: PageProps) {
  const { slug } = await params;
  const car = findCar(slug);
  if (!car) notFound();

  const vehicleSchema = {
    "@context": "https://schema.org",
    "@type": "Car",
    name: car.name,
    brand: { "@type": "Brand", name: brandLabel(car.brand) },
    bodyType: typeLabel(car.type),
    description: car.description,
    image: `${SITE.url}${car.image}`,
    url: `${SITE.url}/cars/${car.slug}`,
    fuelType: "Gasoline",
    vehicleTransmission: car.specs["گیربکس"],
    offers: {
      "@type": "Offer",
      price: effectivePrice(car.price, car.discount),
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      seller: { "@type": "AutoDealer", name: SITE.name },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(vehicleSchema) }}
      />
      <CarDetails car={car} />
    </>
  );
}
