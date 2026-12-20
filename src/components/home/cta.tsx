"use client";

import { CalendarCheck, PhoneCall, ShieldCheck, Sparkles, Truck } from "lucide-react";
import Link from "next/link";
import { useBooking } from "@/components/booking/booking-provider";
import { buttonStyles } from "@/components/ui/button";
import { Container } from "@/components/ui/layout-bits";
import { Reveal } from "@/components/ui/reveal";
import { SITE } from "@/lib/site";

const assurances = [
  { icon: ShieldCheck, label: "ضمانت تعویض ۷ روزه" },
  { icon: Truck, label: "تحویل بیمه‌شده تا درب منزل" },
  { icon: CalendarCheck, label: "بدون تعهد خرید" },
];

export function CtaBand() {
  const { openBooking } = useBooking();
  const telHref = `tel:${SITE.phone.replace(/[^\d+]/g, "")}`;

  return (
    <section className="py-16 lg:py-20">
      <Container>
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-bl from-primary/15 via-surface to-surface p-6 sm:p-9 lg:p-12">
            <div className="luxe-grid absolute inset-0 opacity-40" aria-hidden />
            <div
              className="absolute -top-24 -end-16 size-72 rounded-full bg-primary/10 blur-3xl"
              aria-hidden
            />

            <div className="relative grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
              <div>
                <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-primary">
                  <Sparkles className="size-3.5" /> مشاورهٔ اختصاصی
                </p>
                <h2 className="mt-3 text-h2 font-bold">آماده‌اید پشت فرمان بنشینید؟</h2>
                <p className="mt-3 max-w-xl text-lead leading-8 text-mist-300">
                  یک جلسهٔ خصوصی رزرو کنید؛ خودرو را از نزدیک ببینید، تست درایو کنید و شرایط پرداخت را
                  شفاف بررسی کنید.
                </p>

                <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
                  {assurances.map((item) => (
                    <li
                      key={item.label}
                      className="inline-flex items-center gap-2 text-xs text-mist-300"
                    >
                      <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary">
                        <item.icon className="size-3.5" />
                      </span>
                      {item.label}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-line bg-ink-950/70 p-5 backdrop-blur-sm">
                <p className="text-[11px] font-semibold tracking-[0.16em] text-faint">
                  تماس مستقیم با کارشناس
                </p>
                <a
                  href={telHref}
                  className="mt-2 flex items-center gap-2 text-xl font-black tracking-wide text-text transition-colors hover:text-primary"
                  aria-label={`تماس با ${SITE.name} به شماره ${SITE.phone}`}
                >
                  <PhoneCall className="size-4 shrink-0 text-primary" />
                  <span dir="ltr">{SITE.phone}</span>
                </a>
                <p className="mt-1.5 text-[11px] text-faint">
                  شنبه تا پنجشنبه، ۹ تا ۱۹ — جمعه با هماهنگی قبلی
                </p>

                <div className="mt-4 grid gap-2">
                  <button
                    type="button"
                    onClick={() => openBooking({ mode: "test-drive" })}
                    className={buttonStyles({ size: "lg", className: "w-full" })}
                  >
                    رزرو بازدید خصوصی
                  </button>
                  <Link
                    href="/contact"
                    className={buttonStyles({ variant: "ghost", size: "md", className: "w-full" })}
                  >
                    ارسال پیام و درخواست مشاوره
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
