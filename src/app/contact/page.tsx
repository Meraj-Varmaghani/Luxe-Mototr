import type { Metadata } from "next";
import { Suspense } from "react";
import { ContactSection } from "@/components/contact/contact-section";

export const metadata: Metadata = {
  title: "تماس با ما",
  description:
    "آدرس، تلفن، ساعات کاری و فرم ارسال پیام نمایشگاه لوکس موتورز؛ برای بازدید حضوری یا مشاورهٔ خرید خودرو.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
          <div className="h-8 w-44 animate-pulse rounded bg-surface" />
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="h-72 animate-pulse rounded-2xl bg-surface" />
            <div className="h-72 animate-pulse rounded-2xl bg-surface" />
          </div>
        </div>
      }
    >
      <ContactSection />
    </Suspense>
  );
}
