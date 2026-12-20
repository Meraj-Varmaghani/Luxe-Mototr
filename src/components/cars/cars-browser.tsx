"use client";

import { Filter, RotateCcw, SearchX, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { CarCard } from "@/components/cars/car-card";
import { Button, buttonStyles } from "@/components/ui/button";
import { Container } from "@/components/ui/layout-bits";
import { BODY_TYPE_LABELS, BRAND_FA, brandLabel, type BodyType } from "@/lib/cars";
import { effectivePrice, faNumber, formatPrice, normalizeFa, toEnglishDigits } from "@/lib/format";
import { useLuxe } from "@/lib/store";

type SortKey = "featured" | "price-asc" | "price-desc";

type SearchParamsLike = { get(name: string): string | null };

/** Reads the filters from a query string, ignoring unknown sort values. */
function parseFilters(params: SearchParamsLike) {
  const rawSort = params.get("sort");
  return {
    term: params.get("search") ?? "",
    brand: params.get("brand") ?? "",
    type: params.get("type") ?? "",
    maxPrice: params.get("max") ?? "",
    sort: (rawSort === "price-asc" || rawSort === "price-desc" ? rawSort : "featured") as SortKey,
  };
}

/** Canonical query string written to the address bar for the given filters. */
function serializeFilters(filters: {
  term: string;
  brand: string;
  type: string;
  maxPrice: string;
  sort: SortKey;
}): string {
  const next = new URLSearchParams();
  if (filters.term.trim()) next.set("search", filters.term.trim());
  if (filters.brand) next.set("brand", filters.brand);
  if (filters.type) next.set("type", filters.type);
  if (filters.maxPrice) next.set("max", filters.maxPrice);
  if (filters.sort !== "featured") next.set("sort", filters.sort);
  return next.toString();
}

export function CarsBrowser() {
  const params = useSearchParams();
  const { cars, ready } = useLuxe();

  const initial = parseFilters(params);
  const [term, setTerm] = useState(initial.term);
  const [brand, setBrand] = useState(initial.brand);
  const [type, setType] = useState(initial.type);
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice);
  const [sort, setSort] = useState<SortKey>(initial.sort);

  // Queries this component has written itself and that useSearchParams has not
  // reported back yet. Their echo must not overwrite newer input: clearing the
  // search and immediately picking a brand used to race, and the stale echo
  // reset the brand back to "all".
  const writtenQueries = useRef<string[]>([]);
  const paramsQuery = serializeFilters(parseFilters(params));
  const currentParamsQuery = useRef(paramsQuery);
  useEffect(() => {
    currentParamsQuery.current = paramsQuery;
  }, [paramsQuery]);

  // Keep every filter in sync when the query string changes from elsewhere
  // (header search, browser back/forward, deep links), ignoring our own echo.
  useEffect(() => {
    const incoming = parseFilters(params);
    const incomingQuery = serializeFilters(incoming);
    const pending = writtenQueries.current;
    const echoIndex = pending.indexOf(incomingQuery);
    if (echoIndex !== -1) {
      if (echoIndex === pending.length - 1) pending.length = 0;
      else pending.splice(echoIndex, 1);
      return;
    }
    pending.length = 0;
    setTerm(incoming.term);
    setBrand(incoming.brand);
    setType(incoming.type);
    setMaxPrice(incoming.maxPrice);
    setSort(incoming.sort);
  }, [params]);

  const deferredTerm = useDeferredValue(term);

  const brands = useMemo(
    () => Array.from(new Set(cars.map((car) => car.brand))).sort(),
    [cars],
  );
  const types = useMemo(
    () => Array.from(new Set(cars.map((car) => car.type))) as BodyType[],
    [cars],
  );

  const filtered = useMemo(() => {
    const needle = normalizeFa(deferredTerm);
    const limit = Number.parseFloat(toEnglishDigits(maxPrice));

    const list = cars.filter((car) => {
      const price = effectivePrice(car.price, car.discount);
      if (brand && car.brand !== brand) return false;
      if (type && car.type !== type) return false;
      if (!Number.isNaN(limit) && limit > 0 && price > limit) return false;
      if (needle) {
        const haystack = normalizeFa(
          `${car.name} ${brandLabel(car.brand)} ${BRAND_FA[car.brand] ?? ""} ${BODY_TYPE_LABELS[car.type]}`,
        );
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

    if (sort === "price-asc") {
      list.sort((a, b) => effectivePrice(a.price, a.discount) - effectivePrice(b.price, b.discount));
    } else if (sort === "price-desc") {
      list.sort((a, b) => effectivePrice(b.price, b.discount) - effectivePrice(a.price, a.discount));
    } else {
      list.sort((a, b) => Number(b.featured) - Number(a.featured));
    }

    return list;
  }, [cars, deferredTerm, brand, type, maxPrice, sort]);

  const hasFilters = Boolean(term || brand || type || maxPrice || sort !== "featured");

  useEffect(() => {
    const query = serializeFilters({ term, brand, type, maxPrice, sort });
    if (query !== currentParamsQuery.current) {
      writtenQueries.current.push(query);
      currentParamsQuery.current = query;
    }
    window.history.replaceState(null, "", query ? `/cars?${query}` : "/cars");
  }, [term, brand, type, maxPrice, sort]);

  function resetFilters() {
    setTerm("");
    setBrand("");
    setType("");
    setMaxPrice("");
    setSort("featured");
  }

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (term.trim()) chips.push({ key: "term", label: `«${term.trim()}»`, clear: () => setTerm("") });
  if (brand) chips.push({ key: "brand", label: brandLabel(brand), clear: () => setBrand("") });
  if (type)
    chips.push({
      key: "type",
      label: BODY_TYPE_LABELS[type as BodyType] ?? type,
      clear: () => setType(""),
    });
  if (maxPrice) {
    const limit = Number.parseFloat(toEnglishDigits(maxPrice));
    chips.push({
      key: "max",
      label: `تا ${formatPrice(Number.isNaN(limit) ? 0 : limit)}`,
      clear: () => setMaxPrice(""),
    });
  }
  if (sort !== "featured")
    chips.push({
      key: "sort",
      label: sort === "price-asc" ? "ارزان‌ترین" : "گران‌ترین",
      clear: () => setSort("featured"),
    });

  return (
    <Container className="py-8 lg:py-12">
      <nav aria-label="مسیر صفحه" className="text-xs text-faint">
        <Link href="/" className="transition-colors hover:text-primary">
          خانه
        </Link>
        <span className="mx-2">/</span>
        <span className="text-mist-300">خودروها</span>
      </nav>

      <div className="mt-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-h2 font-black">کلکسیون خودروها</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">
            مشخصات فنی را مقایسه کنید، خودرو را در گاراژ ذخیره کنید یا همان‌جا رزرو و تست درایو
            هماهنگ کنید.
          </p>
        </div>
        <p
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 text-sm text-muted"
        >
          <SlidersHorizontal className="size-4 text-primary/80" />
          {ready ? (
            <>
              <span className="font-bold text-text">{faNumber(filtered.length)}</span>
              خودرو یافت شد
            </>
          ) : (
            "در حال بارگذاری موجودی…"
          )}
        </p>
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2 lg:col-span-2">
            <label htmlFor="filter-search" className="mb-1.5 block text-xs text-muted">
              جستجو
            </label>
            <div className="relative">
              <Filter className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                id="filter-search"
                type="search"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="نام مدل یا برند..."
                className={fieldClass + " ps-9"}
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-brand" className="mb-1.5 block text-xs text-muted">
              برند
            </label>
            <select
              id="filter-brand"
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
              className={fieldClass}
            >
              <option value="">همه برندها</option>
              {brands.map((item) => (
                <option key={item} value={item}>
                  {brandLabel(item)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-type" className="mb-1.5 block text-xs text-muted">
              نوع بدنه
            </label>
            <select
              id="filter-type"
              value={type}
              onChange={(event) => setType(event.target.value)}
              className={fieldClass}
            >
              <option value="">همه انواع</option>
              {types.map((item) => (
                <option key={item} value={item}>
                  {BODY_TYPE_LABELS[item]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-price" className="mb-1.5 block text-xs text-muted">
              حداکثر قیمت (دلار)
            </label>
            <input
              id="filter-price"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              placeholder="مثلاً ۱۵۰۰۰۰"
              className={fieldClass}
              dir="ltr"
            />
          </div>

          <div>
            <label htmlFor="filter-sort" className="mb-1.5 block text-xs text-muted">
              مرتب‌سازی
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              className={fieldClass}
            >
              <option value="featured">پیشنهادی</option>
              <option value="price-asc">ارزان‌ترین</option>
              <option value="price-desc">گران‌ترین</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.length > 0 ? (
              chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] text-primary transition-colors hover:border-primary/50"
                  aria-label={`حذف فیلتر ${chip.label}`}
                >
                  {chip.label}
                  <X className="size-3" />
                </button>
              ))
            ) : (
              <p className="text-[11px] text-faint">
                فیلترها به‌صورت زنده اعمال می‌شوند و در آدرس صفحه ذخیره می‌شوند.
              </p>
            )}
          </div>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="size-3.5" />
              بازنشانی فیلترها
            </Button>
          ) : null}
        </div>
      </div>

      {!ready ? (
        <div
          role="status"
          aria-busy="true"
          className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
        >
          <span className="sr-only">در حال بارگذاری موجودی خودروها…</span>
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div
              key={item}
              aria-hidden
              className="h-80 animate-pulse rounded-2xl border border-line bg-surface"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        cars.length === 0 ? (
          <div className="mt-10 flex flex-col items-center rounded-3xl border border-dashed border-line bg-surface/50 px-6 py-16 text-center">
            <span className="grid size-16 place-items-center rounded-2xl border border-line bg-surface-2 text-faint">
              <SearchX className="size-7" />
            </span>
            <h2 className="mt-4 text-lg font-bold">هنوز خودرویی در موجودی نیست</h2>
            <p className="mt-2 max-w-md text-sm leading-7 text-muted">
              کلکسیون نمایشگاه به‌زودی به‌روزرسانی می‌شود. برای اطلاع از ورود خودروهای جدید با
              کارشناسان ما در تماس باشید.
            </p>
            {hasFilters ? (
              <button type="button" onClick={resetFilters} className={buttonStyles({ className: "mt-5" })}>
                بازنشانی فیلترها
              </button>
            ) : (
              <Link href="/contact" className={buttonStyles({ className: "mt-5" })}>
                تماس با کارشناسان
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-10 flex flex-col items-center rounded-3xl border border-dashed border-line bg-surface/50 px-6 py-16 text-center">
            <span className="grid size-16 place-items-center rounded-2xl border border-line bg-surface-2 text-faint">
              <SearchX className="size-7" />
            </span>
            <h2 className="mt-4 text-lg font-bold">خودرویی با این فیلترها پیدا نشد</h2>
            <p className="mt-2 max-w-md text-sm leading-7 text-muted">
              فیلترها را تغییر دهید یا همهٔ آن‌ها را بازنشانی کنید تا کل کلکسیون را ببینید.
            </p>
            <button type="button" onClick={resetFilters} className={buttonStyles({ className: "mt-5" })}>
              بازنشانی فیلترها
            </button>
          </div>
        )
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((car) => (
            <CarCard key={car.slug} car={car} />
          ))}
        </div>
      )}
    </Container>
  );
}

const fieldClass =
  "h-11 w-full rounded-xl border border-line bg-ink-800 px-3 text-sm text-text placeholder:text-faint focus:border-primary/60 focus:outline-none";
