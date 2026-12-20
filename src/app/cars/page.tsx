import type { Metadata } from "next";
import { Suspense } from "react";
import { CarsBrowser } from "@/components/cars/cars-browser";

export const metadata: Metadata = {
  title: "همه خودروها",
  description:
    "کلکسیون کامل خودروهای لوکس و سوپراسپرت لوکس موتورز؛ فیلتر بر اساس برند، نوع بدنه و قیمت، محاسبهٔ اقساط و رزرو آنلاین.",
  alternates: { canonical: "/cars" },
};

export default function CarsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-2" />
          <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-80 animate-pulse rounded-2xl border border-line bg-surface" />
            ))}
          </div>
        </div>
      }
    >
      <CarsBrowser />
    </Suspense>
  );
}
