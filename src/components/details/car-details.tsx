"use client";

import {
  ArrowRight,
  BadgeCheck,
  Check,
  Heart,
  MessageCircle,
  ShieldCheck,
  Truck,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useBooking } from "@/components/booking/booking-provider";
import { CarCard } from "@/components/cars/car-card";
import { FinancingCalculator } from "@/components/details/financing-calculator";
import { buttonStyles } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { Container, SectionHeading } from "@/components/ui/layout-bits";
import { brandLabel, typeLabel, type Car } from "@/lib/cars";
import { effectivePrice, formatPrice, monthlyPayment } from "@/lib/format";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

export function CarDetails({ car: initialCar }: { car: Car }) {
  const { cars, isSaved, toggleGarage } = useLuxe();
  const { openBooking } = useBooking();

  // The page renders from the server's database read, so the car is available
  // immediately; once the client inventory arrives, its fresher copy wins.
  const car = cars.find((item) => item.slug === initialCar.slug) ?? initialCar;
  const price = effectivePrice(car.price, car.discount);
  const saved = isSaved(car.slug);
  const related = cars.filter((item) => item.slug !== car.slug).slice(0, 3);
  const carSlug = car.slug;
  const carName = car.name;

  function toggleSave() {
    const added = toggleGarage(carSlug);
    toast.success(added ? `${carName} در گاراژ شما ذخیره شد.` : `${carName} از گاراژ حذف شد.`);
  }

  return (
    <Container className="py-6 lg:py-10">
      <nav aria-label="مسیر صفحه" className="flex flex-wrap items-center gap-2 text-xs text-faint">
        <Link href="/" className="transition-colors hover:text-primary">
          خانه
        </Link>
        <span>/</span>
        <Link href="/cars" className="transition-colors hover:text-primary">
          خودروها
        </Link>
        <span>/</span>
        <span className="text-mist-300">{car.name}</span>
      </nav>

      <div className="mt-5 grid gap-7 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
        <div>
          <div className="relative overflow-hidden rounded-3xl border border-line bg-surface">
            <CarImage
              src={car.image}
              alt={`${car.name} — ${brandLabel(car.brand)}`}
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="aspect-[16/11] w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/70 via-transparent to-transparent" />
            <div className="absolute start-4 top-4 flex flex-wrap gap-2">
              <span className="rounded-full border border-white/15 bg-black/40 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                {brandLabel(car.brand)}
              </span>
              <span className="rounded-full border border-white/15 bg-black/40 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                {typeLabel(car.type)}
              </span>
              {car.discount > 0 ? (
                <span className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-fg">
                  {car.discount.toLocaleString("fa-IR")}٪ تخفیف
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={toggleSave}
              aria-pressed={saved}
              aria-label={saved ? "حذف از گاراژ" : "ذخیره در گاراژ"}
              className={cn(
                "absolute end-4 top-4 grid size-11 place-items-center rounded-full border backdrop-blur-md transition-colors",
                saved
                  ? "border-primary/40 bg-primary/20 text-primary"
                  : "border-white/20 bg-black/35 text-white hover:border-primary/40 hover:text-primary",
              )}
            >
              <Heart className={cn("size-5", saved && "fill-primary")} />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { icon: Zap, label: "قدرت", value: car.specs["قدرت موتور"] ?? "-" },
              { icon: BadgeCheck, label: "شتاب", value: car.specs["شتاب ۰ تا ۱۰۰"] ?? "-" },
              { icon: Truck, label: "تحویل", value: "۴۸ ساعته" },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-line bg-surface p-3 text-center">
                <item.icon className="mx-auto size-4 text-primary/80" />
                <p className="mt-1.5 text-[10px] text-faint">{item.label}</p>
                <p className="mt-0.5 text-xs font-bold leading-5">{item.value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary">موجود در نمایشگاه</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">{car.name}</h1>
          <p className="mt-1 text-sm text-muted">
            {brandLabel(car.brand)} • {typeLabel(car.type)} • کارشناسی‌شده
          </p>

          <div className="mt-5 flex flex-wrap items-end gap-3">
            <p className="text-3xl font-black text-text">{formatPrice(price)}</p>
            {car.discount > 0 ? (
              <p className="pb-1 text-sm text-faint line-through">{formatPrice(car.price)}</p>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted">
            قسط تقریبی از {formatPrice(monthlyPayment(price))} در ماه • پیش‌پرداخت ۲۰٪
          </p>

          <p className="mt-5 leading-8 text-mist-300">{car.description}</p>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => openBooking({ slug: car.slug, mode: "reserve" })}
              className={buttonStyles({ size: "lg", className: "flex-1" })}
            >
              رزرو فوری (ودیعه ۱,۰۰۰ دلاری)
            </button>
            <button
              type="button"
              onClick={() => openBooking({ slug: car.slug, mode: "test-drive" })}
              className={buttonStyles({ variant: "secondary", size: "lg", className: "flex-1" })}
            >
              رزرو تست درایو
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleSave}
              className={buttonStyles({ variant: "ghost", size: "sm" })}
            >
              <Heart className={cn("size-4", saved && "fill-primary text-primary")} />
              {saved ? "ذخیره شده در گاراژ" : "ذخیره در گاراژ"}
            </button>
            <Link
              href={`/contact?car=${encodeURIComponent(car.name)}`}
              className={buttonStyles({ variant: "ghost", size: "sm" })}
            >
              <MessageCircle className="size-4" />
              گفتگو با کارشناس
            </Link>
          </div>

          <ul className="mt-6 grid gap-2 border-t border-line pt-5 text-xs text-muted sm:grid-cols-2">
            {["ضمانت تعویض ۷ روزه", "کارشناسی ۱۵۰ نقطه‌ای", "ارسال به سراسر کشور", "بیمهٔ تحویل رایگان"].map(
              (item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" />
                  {item}
                </li>
              ),
            )}
          </ul>
        </div>
      </div>

      <FinancingCalculator price={price} />

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="specs-title" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="specs-title" className="text-lg font-bold">
            مشخصات فنی
          </h2>
          {Object.entries(car.specs).length === 0 ? (
            <p className="mt-4 text-sm text-muted">مشخصات فنی برای این خودرو ثبت نشده است.</p>
          ) : (
            <dl className="mt-4 divide-y divide-line text-sm">
              {Object.entries(car.specs).map(([key, value]) => (
                <div key={key} className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted">{key}</dt>
                  <dd className="font-semibold text-mist-200">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section aria-labelledby="features-title" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="features-title" className="text-lg font-bold">
            امکانات و آپشن‌ها
          </h2>
          {car.features.length === 0 ? (
            <p className="mt-4 text-sm text-muted">امکاناتی برای این خودرو ثبت نشده است.</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {car.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-sm text-mist-300">
                  <Check className="mt-1 size-4 shrink-0 text-primary" />
                  {feature}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 rounded-xl border border-line bg-surface-2 p-4 text-xs leading-6 text-muted">
            <ShieldCheck className="mb-1 inline size-4 text-primary/80" /> همهٔ خودروها با گزارش
            کارشناسی کامل و امکان بازدید فنی توسط کارشناس شما تحویل داده می‌شوند.
          </div>
        </section>
      </div>

      {related.length > 0 ? (
        <section className="mt-12">
          <SectionHeading
            title="گزینه‌های مشابه"
            description="خودروهای دیگری که ممکن است به سلیقهٔ شما نزدیک باشد."
            action={
              <Link href="/cars" className={buttonStyles({ variant: "ghost", size: "sm" })}>
                همه خودروها
                <ArrowRight className="size-4 rotate-180" />
              </Link>
            }
          />
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <CarCard key={item.slug} car={item} />
            ))}
          </div>
        </section>
      ) : null}
    </Container>
  );
}
