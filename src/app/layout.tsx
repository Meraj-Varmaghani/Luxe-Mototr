import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { MobileActionBar } from "@/components/layout/mobile-action-bar";
import { Providers } from "@/components/providers";
import { SITE, hasAddress, hasEmail, hasHours, hasPhone } from "@/lib/site";
import "./globals.css";

const vazirmatn = localFont({
  src: "../fonts/Vazirmatn.woff2",
  variable: "--font-vazirmatn",
  display: "swap",
  weight: "100 900",
  fallback: ["Segoe UI", "Tahoma", "sans-serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "لوکس موتورز | خرید خودروهای لوکس و سوپراسپرت",
    template: "%s | لوکس موتورز",
  },
  description:
    "نمایشگاه لوکس موتورز؛ کلکسیونی دست‌چین از خودروهای لوکس و سوپراسپرت با قیمت شفاف، محاسبهٔ اقساط، تست درایو خصوصی و تحویل VIP.",
  keywords: ["خودرو لوکس", "خرید خودرو", "BMW", "Ferrari", "Mercedes", "نمایشگاه خودرو"],
  applicationName: "لوکس موتورز",
  openGraph: {
    type: "website",
    locale: "fa_IR",
    siteName: "لوکس موتورز",
    url: "/",
    title: "لوکس موتورز | خرید خودروهای لوکس و سوپراسپرت",
    description:
      "کلکسیونی دست‌چین از خودروهای لوکس با قیمت شفاف، محاسبهٔ اقساط و تحویل VIP.",
    images: [{ url: SITE.ogImage, width: 1200, height: 800, alt: "لوکس موتورز" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "لوکس موتورز | خرید خودروهای لوکس و سوپراسپرت",
    description: "کلکسیونی دست‌چین از خودروهای لوکس با قیمت شفاف و تحویل VIP.",
    images: [SITE.ogImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
};

export const viewport: Viewport = {
  themeColor: "#0e0e10",
  colorScheme: "dark",
};

const dealerSchema: Record<string, unknown> = {
  "@context": "https://schema.org",
  "@type": "AutoDealer",
  name: SITE.name,
  url: SITE.url,
  image: `${SITE.url}${SITE.ogImage}`,
  description:
    "نمایشگاه تخصصی خرید و فروش خودروهای لوکس و سوپراسپرت با کارشناسی ۱۵۰ نقطه‌ای و تحویل VIP.",
  priceRange: "$$$$",
  areaServed: "IR",
};

// Real contact details only: an invented phone or New York address next to an
// Iranian domain is worse than publishing none.
if (hasPhone) dealerSchema.telephone = SITE.phone;
if (hasEmail) dealerSchema.email = SITE.email;
if (hasHours) {
  dealerSchema.openingHoursSpecification = [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
      opens: "09:00",
      closes: "19:00",
    },
  ];
}
if (hasAddress) {
  dealerSchema.address = {
    "@type": "PostalAddress",
    streetAddress: SITE.address.street,
    addressLocality: SITE.address.city,
    addressRegion: SITE.address.region,
    addressCountry: SITE.address.country,
  };
}

/** JSON-LD is embedded in HTML; `<` must not be able to close the script tag. */
function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" className={vazirmatn.variable}>
      <body className="flex min-h-dvh flex-col">
        <noscript>
          <style>{`[data-reveal]{opacity:1!important;transform:none!important}`}</style>
        </noscript>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(dealerSchema) }}
        />
        <Providers>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-primary-fg"
          >
            پرش به محتوای اصلی
          </a>
          <Header />
          <main id="main" className="flex-1">
            {children}
          </main>
          <Footer />
          <MobileActionBar />
        </Providers>
      </body>
    </html>
  );
}
