"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Heart, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { buttonStyles } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import type { Car } from "@/lib/cars";
import { brandLabel, typeLabel } from "@/lib/cars";
import { effectivePrice, formatPrice, monthlyPayment } from "@/lib/format";
import { useBooking } from "@/components/booking/booking-provider";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

const COMPARE_SPECS = ["قدرت موتور", "شتاب ۰ تا ۱۰۰", "حداکثر سرعت", "پیشرانه", "گیربکس"];

type Tab = "saved" | "compare";

export function GarageDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { cars, garage, ready, toggleGarage } = useLuxe();
  const { openBooking } = useBooking();
  const [tab, setTab] = useState<Tab>("saved");

  const savedCars = garage
    .map((slug) => cars.find((car) => car.slug === slug))
    .filter((car): car is Car => Boolean(car));

  const compared = savedCars.slice(0, 3);
  const total = savedCars.reduce((sum, car) => sum + effectivePrice(car.price, car.discount), 0);

  function removeCar(car: Car) {
    toggleGarage(car.slug);
    toast.success(`${car.name} از گاراژ شما حذف شد.`);
  }

  function reserveCar(car: Car) {
    onOpenChange(false);
    window.setTimeout(() => openBooking({ slug: car.slug, mode: "reserve" }), 140);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm data-[state=open]:animate-[luxe-fade-in_180ms_ease-out]" />
        <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex h-full w-[92%] max-w-md flex-col border-s border-line bg-surface shadow-luxe outline-none data-[state=open]:animate-[luxe-sheet-in_220ms_ease-out]">
          <div className="flex items-center justify-between gap-4 border-b border-line p-5">
            <div>
              <Dialog.Title className="text-xl font-bold">گاراژ شخصی</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-muted">
                ذخیره، مقایسه و رزرو سریع خودروهای مورد علاقه
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="بستن گاراژ"
              className="grid size-10 place-items-center rounded-full border border-line text-muted transition-colors hover:border-line-strong hover:text-text"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>

          <div
            aria-label="بخش‌های گاراژ"
            className="mx-4 mt-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1"
          >
            {(
              [
                { key: "saved", label: `ذخیره‌شده‌ها (${savedCars.length.toLocaleString("fa-IR")})` },
                { key: "compare", label: "مقایسه" },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={tab === item.key}
                onClick={() => setTab(item.key)}
                className={cn(
                  "rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm",
                  tab === item.key ? "bg-primary text-primary-fg" : "text-muted hover:text-text",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {!ready ? (
              <div role="status" aria-busy="true" className="space-y-3">
                <span className="sr-only">در حال بارگذاری گاراژ…</span>
                {[0, 1].map((item) => (
                  <div
                    key={item}
                    aria-hidden
                    className="h-32 animate-pulse rounded-2xl border border-line bg-surface-2"
                  />
                ))}
              </div>
            ) : savedCars.length === 0 ? (
              <EmptyGarage onNavigate={() => onOpenChange(false)} />
            ) : tab === "saved" ? (
              <ul className="space-y-3">
                {savedCars.map((car) => (
                  <li key={car.slug} className="rounded-2xl border border-line bg-surface-2 p-3">
                    <div className="flex gap-3">
                      <CarImage
                        src={car.image}
                        alt={car.name}
                        sizes="96px"
                        className="h-16 w-24 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/cars/${encodeURIComponent(car.slug)}`}
                          onClick={() => onOpenChange(false)}
                          className="block truncate font-bold hover:text-primary"
                        >
                          {car.name}
                        </Link>
                        <p className="mt-0.5 text-sm text-primary">
                          {formatPrice(effectivePrice(car.price, car.discount))}
                        </p>
                        <p className="mt-0.5 text-[11px] text-faint">
                          قسط {formatPrice(monthlyPayment(effectivePrice(car.price, car.discount)))} / ماه
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCar(car)}
                        aria-label={`حذف ${car.name} از گاراژ`}
                        className="grid size-9 place-items-center self-start rounded-lg text-faint transition-colors hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => reserveCar(car)}
                        className={buttonStyles({ size: "sm", className: "w-full" })}
                      >
                        رزرو فوری
                      </button>
                      <Link
                        href={`/cars/${encodeURIComponent(car.slug)}`}
                        onClick={() => onOpenChange(false)}
                        className={buttonStyles({ variant: "secondary", size: "sm", className: "w-full" })}
                      >
                        جزئیات
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <CompareTable cars={compared} />
            )}
          </div>

          <div className="border-t border-line p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">ارزش کل گاراژ</span>
              <strong className="text-base text-primary">{ready ? formatPrice(total) : "—"}</strong>
            </div>
            <Link
              href="/cars"
              onClick={() => onOpenChange(false)}
              className={buttonStyles({ variant: "secondary", className: "mt-4 w-full" })}
            >
              مشاهده کل کلکسیون
            </Link>
            <p className="mt-3 flex items-center justify-around gap-3 text-[11px] text-faint">
              <span className="inline-flex items-center gap-1">
                <Heart className="size-3" /> ذخیره در گاراژ
              </span>
              <span className="inline-flex items-center gap-1">
                <Search className="size-3" /> مقایسهٔ مشخصات
              </span>
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function EmptyGarage({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <span className="grid size-16 place-items-center rounded-2xl border border-line bg-surface-2 text-faint">
        <Heart className="size-7" />
      </span>
      <p className="mt-4 font-semibold">گاراژ شما خالی است</p>
      <p className="mt-1 text-sm leading-6 text-muted">
        روی آیکون قلب هر خودرو بزنید تا اینجا ذخیره شود و بعداً راحت پیدایش کنید.
      </p>
      <Link
        href="/cars"
        onClick={onNavigate}
        className={buttonStyles({ variant: "secondary", className: "mt-5" })}
      >
        مشاهده کلکسیون
      </Link>
    </div>
  );
}

function CompareTable({ cars }: { cars: Car[] }) {
  if (cars.length < 2) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <span className="grid size-16 place-items-center rounded-2xl border border-line bg-surface-2 text-faint">
          <Search className="size-7" />
        </span>
        <p className="mt-4 font-semibold">برای مقایسه حداقل دو خودرو ذخیره کنید</p>
        <p className="mt-1 text-sm leading-6 text-muted">
          تا سه خودرو را در گاراژ ذخیره کنید تا مشخصات فنی آن‌ها را کنار هم ببینید.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <table className="w-full table-fixed border-collapse text-[11px] sm:text-xs">
        <caption className="sr-only">مقایسهٔ مشخصات خودروهای ذخیره‌شده</caption>
        <thead>
          <tr className="bg-surface-2">
            <th scope="col" className="w-[24%] px-2 py-3 text-start font-medium text-faint">
              مشخصه
            </th>
            {cars.map((car) => (
              <th key={car.slug} scope="col" className="px-2 py-3 text-start font-bold text-mist-100">
                <span className="line-clamp-2 break-words">{car.name}</span>
                <span className="mt-1 block text-[10px] font-normal text-faint">
                  {brandLabel(car.brand)} • {typeLabel(car.type)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          <tr>
            <th scope="row" className="px-2 py-2.5 text-start font-normal text-faint">
              قیمت
            </th>
            {cars.map((car) => (
              <td key={car.slug} className="px-2 py-2.5 font-bold text-primary">
                {formatPrice(effectivePrice(car.price, car.discount))}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className="px-2 py-2.5 text-start font-normal text-faint">
              قسط ماهانه
            </th>
            {cars.map((car) => (
              <td key={car.slug} className="px-2 py-2.5 break-words text-mist-200">
                {formatPrice(monthlyPayment(effectivePrice(car.price, car.discount)))}
              </td>
            ))}
          </tr>
          {COMPARE_SPECS.map((spec) => (
            <tr key={spec}>
              <th scope="row" className="px-2 py-2.5 text-start font-normal text-faint">
                {spec}
              </th>
              {cars.map((car) => (
                <td key={car.slug} className="px-2 py-2.5 break-words text-mist-200">
                  {car.specs[spec] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
