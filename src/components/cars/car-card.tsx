"use client";

import { Calculator, Heart, Zap } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useBooking } from "@/components/booking/booking-provider";
import { buttonStyles } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import type { Car } from "@/lib/cars";
import { brandLabel, typeLabel } from "@/lib/cars";
import { effectivePrice, formatPrice, monthlyPayment } from "@/lib/format";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

export function CarCard({ car, className }: { car: Car; className?: string }) {
  const { isSaved, toggleGarage } = useLuxe();
  const { openBooking } = useBooking();
  const saved = isSaved(car.slug);
  const price = effectivePrice(car.price, car.discount);
  const detailsUrl = `/cars/${encodeURIComponent(car.slug)}`;

  function handleSave() {
    const added = toggleGarage(car.slug);
    toast.success(added ? `${car.name} در گاراژ شما ذخیره شد.` : `${car.name} از گاراژ حذف شد.`);
  }

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-colors duration-300 hover:border-primary/30 hover:shadow-card",
        className,
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-ink-800">
        <Link href={detailsUrl} aria-label={`مشاهده جزئیات ${car.name}`} className="block h-full w-full">
          <CarImage
            src={car.image}
            alt={car.name}
            sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        </Link>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/80 via-transparent to-transparent" />

        {car.discount > 0 ? (
          <span className="absolute start-3 top-3 rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-fg">
            {car.discount.toLocaleString("fa-IR")}٪ تخفیف
          </span>
        ) : null}

        <button
          type="button"
          onClick={handleSave}
          aria-pressed={saved}
          aria-label={saved ? `حذف ${car.name} از گاراژ` : `ذخیره ${car.name} در گاراژ`}
          className={cn(
            "absolute end-3 top-3 grid size-10 place-items-center rounded-full border backdrop-blur-md transition-colors",
            saved
              ? "border-primary/40 bg-primary/20 text-primary"
              : "border-white/15 bg-black/35 text-white/80 hover:border-primary/40 hover:text-primary",
          )}
        >
          <Heart className={cn("size-4", saved && "fill-primary")} />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={detailsUrl} className="block">
              <h3 className="truncate text-lg font-bold transition-colors group-hover:text-primary">
                {car.name}
              </h3>
            </Link>
            <p className="mt-1 text-xs text-muted">
              {brandLabel(car.brand)} • {typeLabel(car.type)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {car.specs["قدرت موتور"] ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] text-mist-300">
              <Zap className="size-3 text-primary/80" />
              {car.specs["قدرت موتور"]}
            </span>
          ) : null}
          {car.specs["شتاب ۰ تا ۱۰۰"] ? (
            <span className="rounded-md bg-white/5 px-2 py-1 text-[11px] text-mist-300">
              ۰ تا ۱۰۰: {car.specs["شتاب ۰ تا ۱۰۰"]}
            </span>
          ) : null}
        </div>

        <div className="mt-4 flex items-end justify-between gap-2 border-t border-line pt-4">
          <div>
            <p className="text-lg font-extrabold text-text">
              {formatPrice(price)}
              {car.discount > 0 ? (
                <span className="ms-2 align-middle text-xs font-medium text-faint line-through">
                  {formatPrice(car.price)}
                </span>
              ) : null}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted">
              <Calculator className="size-3" />
              قسط حدود {formatPrice(monthlyPayment(price))} / ماه
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link href={detailsUrl} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            جزئیات
          </Link>
          <button
            type="button"
            onClick={() => openBooking({ slug: car.slug, mode: "reserve" })}
            className={buttonStyles({ size: "sm" })}
          >
            رزرو فوری
          </button>
        </div>
      </div>
    </article>
  );
}
