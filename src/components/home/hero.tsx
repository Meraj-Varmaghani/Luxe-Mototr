"use client";

import { ArrowLeft, BadgeCheck, Gauge, ShieldCheck, Sparkles, Truck } from "lucide-react";
import Link from "next/link";
import { useBooking } from "@/components/booking/booking-provider";
import { buttonStyles } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { Container } from "@/components/ui/layout-bits";
import { effectivePrice, formatPrice, monthlyPayment } from "@/lib/format";
import { useLuxe } from "@/lib/store";

export function Hero() {
  const { openBooking } = useBooking();
  const { cars, ready } = useLuxe();
  // Pull the spotlight car from the live inventory so admin edits to price
  // and image are reflected on the home page instead of a hardcoded card.
  const hero = cars.find((car) => car.slug === "bmw-m4") ?? cars.find((car) => car.featured) ?? cars[0];
  const heroPrice = hero ? effectivePrice(hero.price, hero.discount) : 0;
  const heroZeroToHundred = hero?.specs["شتاب ۰ تا ۱۰۰"];

  return (
    <section className="relative overflow-hidden border-b border-line">
      <div className="luxe-grid absolute inset-0 opacity-70" aria-hidden />
      <div
        className="absolute -top-40 start-1/3 h-[520px] w-[520px] rounded-full bg-primary/10 blur-[140px]"
        aria-hidden
      />
      <Container className="relative grid gap-12 py-12 lg:grid-cols-[1.02fr_1fr] lg:items-center lg:py-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/8 px-3.5 py-1.5 text-xs font-medium text-primary">
            <Sparkles className="size-3.5" />
            کلکسیون ۲۰۲۶ • نمایشگاه نیویورک
          </p>

          <h1 className="mt-5 text-display font-black leading-[1.15] tracking-tight">
            تجربه‌ای ناب از
            <br className="hidden sm:block" /> رانندگی <span className="text-gold-gradient">لوکس</span>
          </h1>

          <p className="mt-5 max-w-xl text-lead leading-8 text-mist-300">
            مجموعه‌ای دست‌چین از برترین خودروهای لوکس و سوپراسپرت؛ با قیمت شفاف، محاسبهٔ لحظه‌ای اقساط
            و تحویل مسقف تا درب منزل شما.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/cars" className={buttonStyles({ size: "lg" })}>
              مشاهده کلکسیون
              <ArrowLeft className="size-4" />
            </Link>
            <button
              type="button"
              onClick={() => openBooking({ mode: "test-drive" })}
              className={buttonStyles({ variant: "secondary", size: "lg" })}
            >
              رزرو بازدید خصوصی
            </button>
          </div>

          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
            {[
              { icon: BadgeCheck, label: "کارشناسی ۱۵۰ نقطه‌ای" },
              { icon: ShieldCheck, label: "شرایط اقساط منعطف" },
              { icon: Truck, label: "تحویل VIP در ۴۸ ساعت" },
            ].map((item) => (
              <li key={item.label} className="inline-flex items-center gap-1.5">
                <item.icon className="size-4 text-primary" />
                {item.label}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <div
            className="absolute inset-x-6 top-8 h-3/4 rounded-[2.5rem] bg-primary/15 blur-3xl"
            aria-hidden
          />
          <div
            role="status"
            aria-busy={!ready}
            className="relative overflow-hidden rounded-[2rem] border border-line bg-surface shadow-luxe"
          >
            {!ready ? (
              <div aria-hidden className="h-[280px] w-full animate-pulse bg-surface-2 sm:h-[360px] lg:h-[420px]" />
            ) : (
              <CarImage
                src={hero?.image ?? "/images/car-placeholder.svg"}
                alt={hero ? `${hero.name} در نمایشگاه لوکس موتورز` : "کلکسیون لوکس موتورز"}
                priority
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="h-[280px] w-full object-cover sm:h-[360px] lg:h-[420px]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/20 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5">
              {hero ? (
                <div>
                  <p className="text-xs text-mist-300">پیشنهاد ویژهٔ این هفته</p>
                  <p className="mt-1 text-lg font-bold">{hero.name}</p>
                  <p className="mt-0.5 text-sm text-primary">
                    {formatPrice(heroPrice)}
                    <span className="ms-2 text-xs text-muted">
                      قسط از {formatPrice(monthlyPayment(heroPrice))}
                    </span>
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs text-mist-300">
                    {ready ? "کلکسیون لوکس موتورز" : "در حال بارگذاری موجودی…"}
                  </p>
                  <p className="mt-1 text-lg font-bold">
                    {ready ? "هنوز خودرویی در موجودی نیست" : "در حال آماده‌سازی پیشنهاد ویژه"}
                  </p>
                  {ready ? (
                    <p className="mt-0.5 text-sm text-muted">
                      خودروهای تازه به‌زودی در این بخش نمایش داده می‌شوند.
                    </p>
                  ) : (
                    <span className="sr-only">در حال بارگذاری موجودی خودروها</span>
                  )}
                </div>
              )}
              <Link
                href={hero ? `/cars/${encodeURIComponent(hero.slug)}` : "/cars"}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 backdrop-blur-md transition-colors hover:border-primary/50 hover:text-primary"
                aria-label={hero ? `مشاهده ${hero.name}` : "مشاهده کلکسیون"}
              >
                <ArrowLeft className="size-5" />
              </Link>
            </div>
          </div>

          {hero && heroZeroToHundred ? (
            <div className="absolute -start-3 top-6 hidden rounded-2xl border border-line bg-surface/95 p-3 shadow-card backdrop-blur-md sm:block">
              <p className="flex items-center gap-1.5 text-[11px] text-muted">
                <Gauge className="size-3.5 text-primary" /> شتاب ۰ تا ۱۰۰
              </p>
              <p className="mt-0.5 text-xl font-extrabold">
                {heroZeroToHundred.replace(" ثانیه", "")}{" "}
                <span className="text-xs font-medium text-muted">ثانیه</span>
              </p>
            </div>
          ) : null}

          <div className="absolute -end-3 bottom-24 hidden rounded-2xl border border-line bg-surface/95 p-3 shadow-card backdrop-blur-md sm:block">
            <p className="text-[11px] text-muted">ودیعهٔ قابل استرداد</p>
            <p className="mt-0.5 text-lg font-extrabold text-primary">{formatPrice(1000)}</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
