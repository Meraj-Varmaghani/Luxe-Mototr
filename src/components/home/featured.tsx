"use client";

import { ArrowLeft, ArrowUpRight, Calculator, Heart, Sparkles, Zap } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useBooking } from "@/components/booking/booking-provider";
import { CarCard } from "@/components/cars/car-card";
import { buttonStyles } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { Container, SectionHeading } from "@/components/ui/layout-bits";
import { Reveal } from "@/components/ui/reveal";
import { brandLabel, typeLabel, type Car } from "@/lib/cars";
import { effectivePrice, formatPrice, monthlyPayment } from "@/lib/format";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

export function FeaturedCars() {
  const { cars, ready, isSaved, toggleGarage } = useLuxe();
  const { openBooking } = useBooking();

  const featured = cars.filter((car) => car.featured).slice(0, 3);
  const list = featured.length > 0 ? featured : cars.slice(0, 3);
  const [spotlight, ...rest] = list;

  return (
    <section className="py-16 lg:py-20">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="انتخاب کارشناسان"
            title="خودروهای ویژه"
            description="برترین مدل‌های آمادهٔ تحویل فوری در نمایشگاه یا ارسال ویژه به محل شما."
            action={
              <Link href="/cars" className={buttonStyles({ variant: "ghost", size: "sm" })}>
                همه خودروها
                <ArrowLeft className="size-4" />
              </Link>
            }
          />
        </Reveal>

        {!ready ? (
          <div role="status" aria-busy="true" className="mt-8 space-y-5">
            <span className="sr-only">در حال بارگذاری خودروهای ویژه…</span>
            <div aria-hidden className="min-h-[22rem] animate-pulse rounded-3xl border border-line bg-surface sm:min-h-[26rem] lg:min-h-[30rem]" />
            <div className="grid gap-5 sm:grid-cols-2">
              {[0, 1].map((item) => (
                <div
                  key={item}
                  aria-hidden
                  className="h-72 animate-pulse rounded-2xl border border-line bg-surface"
                />
              ))}
            </div>
          </div>
        ) : spotlight ? (
          <div className="mt-8 space-y-5">
            <Reveal>
              <SpotlightCard
                car={spotlight}
                saved={isSaved(spotlight.slug)}
                onToggleSave={() => {
                  const added = toggleGarage(spotlight.slug);
                  toast.success(
                    added
                      ? `${spotlight.name} در گاراژ شما ذخیره شد.`
                      : `${spotlight.name} از گاراژ حذف شد.`,
                  );
                }}
                onReserve={() => openBooking({ slug: spotlight.slug, mode: "reserve" })}
              />
            </Reveal>

            <div className="grid gap-5 sm:grid-cols-2">
              {rest.map((car, index) => (
                <Reveal key={car.slug} delay={0.06 + index * 0.06} className="h-full">
                  <CarCard car={car} className="h-full" />
                </Reveal>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-line bg-surface/50 px-6 py-14 text-center">
            <h3 className="text-lg font-bold">هنوز خودرویی در موجودی نیست</h3>
            <p className="mt-2 max-w-md text-sm leading-7 text-muted">
              موجودی نمایشگاه در حال به‌روزرسانی است. برای پیگیری یا مشاوره با کارشناسان ما تماس
              بگیرید.
            </p>
            <Link href="/contact" className={buttonStyles({ variant: "secondary", className: "mt-5" })}>
              تماس با کارشناسان
            </Link>
          </div>
        )}
      </Container>
    </section>
  );
}

function SpotlightCard({
  car,
  saved,
  onToggleSave,
  onReserve,
}: {
  car: Car;
  saved: boolean;
  onToggleSave: () => void;
  onReserve: () => void;
}) {
  const price = effectivePrice(car.price, car.discount);
  const detailsUrl = `/cars/${encodeURIComponent(car.slug)}`;

  return (
    <article className="group relative flex min-h-[22rem] flex-col justify-end overflow-hidden rounded-3xl border border-line bg-ink-800 sm:min-h-[26rem] lg:min-h-[30rem]">
      <Link href={detailsUrl} aria-label={`مشاهده جزئیات ${car.name}`} className="absolute inset-0">
        <CarImage
          src={car.image}
          alt={car.name}
          sizes="(min-width: 1280px) 1200px, 100vw"
          className="h-full w-full object-cover object-center transition-transform duration-[900ms] group-hover:scale-[1.03]"
        />
      </Link>

      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/50 to-transparent"
        aria-hidden
      />
      <div className="pointer-events-none absolute inset-0 luxe-grid opacity-25" aria-hidden />

      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 p-5 sm:p-7">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-fg">
          <Sparkles className="size-3.5" />
          پیشنهاد ویژه
        </span>
        <button
          type="button"
          onClick={onToggleSave}
          aria-pressed={saved}
          aria-label={saved ? `حذف ${car.name} از گاراژ` : `ذخیره ${car.name} در گاراژ`}
          className={cn(
            "grid size-10 place-items-center rounded-full border backdrop-blur-md transition-colors",
            saved
              ? "border-primary/40 bg-primary/20 text-primary"
              : "border-white/20 bg-black/40 text-white/85 hover:border-primary/40 hover:text-primary",
          )}
        >
          <Heart className={cn("size-4", saved && "fill-primary")} />
        </button>
      </div>

      <div className="relative z-10 mt-auto p-5 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.18em] text-primary">
              {brandLabel(car.brand)}
            </p>
            <h3 className="mt-2 text-h2 font-black leading-tight text-white">
              <Link href={detailsUrl} className="hover:text-primary">
                {car.name}
              </Link>
            </h3>
            <p className="mt-1.5 text-xs text-mist-300">
              {typeLabel(car.type)} • کارشناسی‌شده و آمادهٔ تحویل
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {car.specs["قدرت موتور"] ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] text-mist-200 backdrop-blur">
                  <Zap className="size-3 text-primary" />
                  {car.specs["قدرت موتور"]}
                </span>
              ) : null}
              {car.specs["شتاب ۰ تا ۱۰۰"] ? (
                <span className="rounded-md bg-white/10 px-2 py-1 text-[11px] text-mist-200 backdrop-blur">
                  ۰ تا ۱۰۰: {car.specs["شتاب ۰ تا ۱۰۰"]}
                </span>
              ) : null}
            </div>
          </div>

          <div className="shrink-0 border-t border-white/15 pt-4 lg:border-0 lg:pt-0 lg:text-end">
            <p className="text-xl font-extrabold text-white">
              {formatPrice(price)}
              {car.discount > 0 ? (
                <span className="ms-2 align-middle text-xs font-medium text-mist-400 line-through">
                  {formatPrice(car.price)}
                </span>
              ) : null}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-mist-300">
              <Calculator className="size-3" />
              قسط حدود {formatPrice(monthlyPayment(price))} / ماه
            </p>

            <div className="mt-3 flex gap-2">
              <Link href={detailsUrl} className={buttonStyles({ variant: "secondary", size: "sm" })}>
                جزئیات
                <ArrowUpRight className="size-3.5" />
              </Link>
              <button type="button" onClick={onReserve} className={buttonStyles({ size: "sm" })}>
                رزرو فوری
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
