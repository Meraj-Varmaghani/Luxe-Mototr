"use client";

import {
  BadgePercent,
  BarChart3,
  CalendarCheck,
  CarFront,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CarFormDialog } from "@/components/admin/car-form-dialog";
import { MfaSettings } from "@/components/admin/mfa-settings";
import { Button, buttonStyles } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { brandLabel, typeLabel, type Car } from "@/lib/cars";
import { downloadCsv } from "@/lib/csv";
import { faNumber, formatDateFa, formatPrice, normalizeFa } from "@/lib/format";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

const InventoryChart = dynamic(
  () => import("@/components/admin/inventory-chart").then((module) => module.InventoryChart),
  {
    ssr: false,
    loading: () => <div className="h-[280px] animate-pulse rounded-xl bg-surface-2" />,
  },
);

const RESERVATION_PAGE_SIZE = 20;
const MESSAGE_PAGE_SIZE = 10;

function Pager({
  total,
  limit,
  offset,
  loading,
  onOffset,
}: {
  total: number;
  limit: number;
  offset: number;
  loading: boolean;
  onOffset: (offset: number) => void;
}) {
  if (total <= limit) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
      <span>
        نمایش {faNumber(offset + 1)} تا {faNumber(Math.min(offset + limit, total))} از {faNumber(total)}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOffset(Math.max(0, offset - limit))}
          disabled={offset === 0 || loading}
          className="inline-flex h-8 items-center rounded-lg border border-line px-3 transition-colors hover:border-line-strong hover:text-text disabled:opacity-40"
        >
          قبلی
        </button>
        <button
          type="button"
          onClick={() => onOffset(offset + limit)}
          disabled={offset + limit >= total || loading}
          className="inline-flex h-8 items-center rounded-lg border border-line px-3 transition-colors hover:border-line-strong hover:text-text disabled:opacity-40"
        >
          بعدی
        </button>
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const router = useRouter();
  const {
    ready,
    isAdmin,
    role,
    cars,
    reservations,
    reservationsTotal,
    reservationsLoading,
    messages,
    messagesTotal,
    messagesLoading,
    logout,
    deleteCar,
    resetCars,
    loadReservations,
    deleteReservation,
    loadMessages,
    deleteMessage,
  } = useLuxe();

  const [formOpen, setFormOpen] = useState(false);
  const [editingCar, setEditingCar] = useState<Car | null>(null);
  const [deleteSlug, setDeleteSlug] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [deleteReservationId, setDeleteReservationId] = useState<string | null>(null);
  const [deleteMessageId, setDeleteMessageId] = useState<string | null>(null);
  const [reservationQuery, setReservationQuery] = useState("");
  const [reservationOffset, setReservationOffset] = useState(0);
  const [messageQuery, setMessageQuery] = useState("");
  const [messageOffset, setMessageOffset] = useState(0);
  const [carQuery, setCarQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (ready && !isAdmin) router.replace("/login");
  }, [ready, isAdmin, router]);

  // Search runs on the server, so typing waits 300 ms before it hits the API.
  useEffect(() => {
    if (!ready || !isAdmin) return;
    const timer = window.setTimeout(
      () => {
        void loadReservations({
          q: reservationQuery,
          offset: reservationOffset,
          limit: RESERVATION_PAGE_SIZE,
        });
      },
      reservationQuery ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [ready, isAdmin, reservationQuery, reservationOffset, loadReservations]);

  useEffect(() => {
    if (!ready || !isAdmin) return;
    const timer = window.setTimeout(
      () => {
        void loadMessages({ q: messageQuery, offset: messageOffset, limit: MESSAGE_PAGE_SIZE });
      },
      messageQuery ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [ready, isAdmin, messageQuery, messageOffset, loadMessages]);

  const reloadReservations = useCallback(
    (offset: number) => {
      void loadReservations({ q: reservationQuery, offset, limit: RESERVATION_PAGE_SIZE });
    },
    [loadReservations, reservationQuery],
  );

  const stats = useMemo(() => {
    const inventoryValue = cars.reduce((sum, car) => sum + car.price, 0);
    const discounts = cars.filter((car) => car.discount > 0).length;
    const average = cars.length > 0 ? Math.round(inventoryValue / cars.length) : 0;
    return { inventoryValue, discounts, average };
  }, [cars]);

  const brandTotals = useMemo(() => {
    const map = new Map<string, { value: number; count: number }>();
    cars.forEach((car) => {
      const current = map.get(car.brand) ?? { value: 0, count: 0 };
      map.set(car.brand, { value: current.value + car.price, count: current.count + 1 });
    });
    return Array.from(map.entries()).map(([brand, item]) => ({
      brand: brandLabel(brand),
      value: item.value,
      count: item.count,
    }));
  }, [cars]);

  const topBrand = useMemo(() => {
    if (brandTotals.length === 0) return "-";
    return [...brandTotals].sort((a, b) => b.value - a.value)[0]?.brand ?? "-";
  }, [brandTotals]);

  const filteredCars = useMemo(() => {
    const needle = normalizeFa(carQuery);
    if (!needle) return cars;
    return cars.filter((car) =>
      normalizeFa(`${car.name} ${brandLabel(car.brand)} ${typeLabel(car.type)} ${car.slug}`).includes(
        needle,
      ),
    );
  }, [cars, carQuery]);

  const canManage = role === "owner";

  function denyManage() {
    toast.error("این حساب فقط اجازهٔ مشاهده دارد؛ برای این کار با حساب مدیر اصلی وارد شوید.");
  }

  function exportCars() {
    if (!canManage) {
      denyManage();
      return;
    }
    downloadCsv(
      "luxe-inventory.csv",
      filteredCars.map((car) => ({
        خودرو: car.name,
        شناسه: car.slug,
        برند: brandLabel(car.brand),
        بدنه: typeLabel(car.type),
        "قیمت (تومان)": car.price,
        "تخفیف (٪)": car.discount,
        ویژه: car.featured ? "بله" : "خیر",
      })),
    );
    toast.success("فایل CSV موجودی آماده شد.");
  }

  async function copyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
    } catch {
      toast.error("کپی کد ممکن نشد.");
    }
  }

  async function downloadExport(type: "messages" | "reservations", filename: string) {
    if (!canManage) {
      denyManage();
      return;
    }
    try {
      const response = await fetch(`/api/admin/export?type=${type}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("export failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("فایل CSV آماده شد.");
    } catch {
      toast.error("خروجی گرفتن ممکن نشد.");
    }
  }

  function exportReservations() {
    void downloadExport("reservations", "luxe-reservations.csv");
  }

  function exportMessages() {
    void downloadExport("messages", "luxe-messages.csv");
  }

  async function handleDeleteReservation(id: string) {
    if (!canManage) {
      denyManage();
      return;
    }
    const ok = await deleteReservation(id);
    setDeleteReservationId(null);
    if (!ok) {
      toast.error("حذف رزرو ممکن نشد.");
      return;
    }
    toast.success("رزرو حذف شد.");
    if (reservations.length <= 1 && reservationOffset > 0) {
      setReservationOffset(Math.max(0, reservationOffset - RESERVATION_PAGE_SIZE));
      return;
    }
    reloadReservations(reservationOffset);
  }

  async function handleDeleteMessage(id: string) {
    if (!canManage) {
      denyManage();
      return;
    }
    const ok = await deleteMessage(id);
    setDeleteMessageId(null);
    if (!ok) {
      toast.error("حذف پیام ممکن نشد.");
      return;
    }
    toast.success("پیام حذف شد.");
    if (messages.length <= 1 && messageOffset > 0) {
      setMessageOffset(Math.max(0, messageOffset - MESSAGE_PAGE_SIZE));
      return;
    }
    void loadMessages({ q: messageQuery, offset: messageOffset, limit: MESSAGE_PAGE_SIZE });
  }

  async function handleResetCars() {
    if (!canManage) {
      denyManage();
      return;
    }
    if (resetting) return;
    setResetting(true);
    try {
      await resetCars();
      setConfirmReset(false);
      toast.success("موجودی به داده‌های نمونه بازگشت.");
    } catch (error) {
      setConfirmReset(false);
      toast.error(error instanceof Error ? error.message : "بازنشانی موجودی ممکن نشد.");
    } finally {
      setResetting(false);
    }
  }

  async function handleDeleteCar(car: Car) {
    if (!canManage) {
      denyManage();
      return;
    }
    if (deletingSlug) return;
    setDeletingSlug(car.slug);
    try {
      await deleteCar(car.slug);
      setDeleteSlug(null);
      toast.success(`${car.name} حذف شد.`);
    } catch (error) {
      setDeleteSlug(null);
      toast.error(error instanceof Error ? error.message : "حذف خودرو ممکن نشد.");
    } finally {
      setDeletingSlug(null);
    }
  }

  if (!ready || !isAdmin) {
    return (
      <div className="mx-auto flex w-full max-w-7xl items-center justify-center px-5 py-24 text-muted">
        <Loader2 className="me-2 size-5 animate-spin text-primary" />
        در حال بارگذاری داشبورد…
      </div>
    );
  }

  function handleLogout() {
    void logout();
    toast.success("از پنل خارج شدید.");
    router.replace("/login");
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-primary">پنل مدیریت</p>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">داشبورد لوکس موتورز</h1>
          <p className="mt-1.5 text-sm text-muted">
            موجودی خودروها روی سرور ذخیره می‌شود و بلافاصله در سایت دیده می‌شود؛ رزروها و پیام‌های
            مشتریان هم در همین داشبورد، همراه با خروجی CSV.
          </p>
        </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/" className={buttonStyles({ variant: "secondary", size: "sm" })}>
          <ExternalLink className="size-4" />
          مشاهده سایت
        </Link>
        <Button variant="ghost" size="sm" onClick={handleLogout}>
          <LogOut className="size-4" />
          خروج
        </Button>
      </div>
      </div>

      {!canManage ? (
        <div className="mt-5 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-xs leading-6 text-mist-300 sm:text-sm">
          این حساب فقط اجازهٔ مشاهده دارد. حذف پیام و رزرو، خروجی گرفتن و تغییر موجودی فقط با حساب
          مدیر اصلی انجام می‌شود؛ هر تلاش هم در گزارش رویدادها ثبت می‌شود.
        </div>
      ) : null}

      <section aria-label="آمار کلی" className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { icon: CarFront, value: faNumber(cars.length), label: "خودرو در موجودی" },
          { icon: BadgePercent, value: faNumber(stats.discounts), label: "تخفیف فعال" },
          { icon: CalendarCheck, value: faNumber(reservationsTotal), label: "رزرو و تست درایو" },
          { icon: MessageSquare, value: faNumber(messagesTotal), label: "پیام مشتریان" },
          { icon: Wallet, value: formatPrice(stats.inventoryValue), label: "ارزش موجودی" },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-line bg-surface p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
              <stat.icon className="size-4" />
            </span>
            <p className="mt-3 text-lg font-black leading-tight">{stat.value}</p>
            <p className="mt-0.5 text-[11px] text-muted">{stat.label}</p>
          </div>
        ))}
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold">
                <BarChart3 className="size-4 text-primary" /> ارزش موجودی به تفکیک برند
              </h2>
              <p className="mt-1 text-xs text-muted">مجموع قیمت خودروهای هر برند، بدون احتساب تخفیف.</p>
            </div>
          </div>
          <div className="mt-4">
            {brandTotals.length > 0 ? (
              <InventoryChart data={brandTotals} />
            ) : (
              <div className="grid h-[280px] place-items-center text-sm text-muted">
                خودرویی برای نمایش وجود ندارد.
              </div>
            )}
          </div>
        </section>

        <section className="grid gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-base font-bold">خلاصهٔ سریع</h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
              <dt className="text-muted">میانگین قیمت خودرو</dt>
              <dd className="font-semibold">{formatPrice(stats.average)}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
              <dt className="text-muted">برند با بیشترین ارزش</dt>
              <dd className="font-semibold">{topBrand}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
              <dt className="text-muted">آخرین رزرو</dt>
              <dd className="font-semibold">
                {reservations[0] ? reservations[0].customerName : "—"}
              </dd>
            </div>
          </dl>
          <p className="mt-auto rounded-xl border border-primary/15 bg-primary/5 p-3 text-[11px] leading-6 text-muted">
            هر رزرو جدید بلافاصله در همین جدول ثبت می‌شود. برای تست، از سایت یک رزرو ثبت کنید و
            صفحه را تازه کنید.
          </p>
        </section>
      </div>

      {canManage ? <MfaSettings /> : null}

      <section className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">مدیریت خودروها</h2>
            <p className="mt-0.5 text-xs text-muted">
              {faNumber(cars.length)} خودرو — تغییرات روی سرور ذخیره و بلافاصله در سایت اعمال می‌شود.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
              <input
                value={carQuery}
                onChange={(event) => setCarQuery(event.target.value)}
                placeholder="جستجوی خودرو"
                aria-label="جستجوی خودرو در موجودی"
                className="h-9 w-full rounded-lg border border-line bg-ink-800 ps-8 pe-3 text-xs placeholder:text-faint focus:border-primary/60 focus:outline-none sm:w-44"
              />
            </div>
            <Button variant="ghost" size="sm" onClick={exportCars} disabled={filteredCars.length === 0}>
              <Download className="size-3.5" />
              CSV
            </Button>
            {confirmReset ? (
              <span className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-2 py-1 text-xs text-warning">
                موجودی فعلی جایگزین داده‌های نمونه شود؟
                <button
                  type="button"
                  onClick={() => void handleResetCars()}
                  disabled={resetting}
                  className="font-bold text-danger disabled:opacity-50"
                >
                  {resetting ? "در حال بازنشانی…" : "بله"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  disabled={resetting}
                  className="text-muted disabled:opacity-50"
                >
                  لغو
                </button>
              </span>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)} disabled={resetting}>
                <RotateCcw className="size-3.5" />
                بازنشانی نمونه
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                if (!canManage) {
                  denyManage();
                  return;
                }
                setEditingCar(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-4" />
              افزودن خودرو
            </Button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-3 text-start font-medium">خودرو</th>
                <th className="px-3 py-3 text-start font-medium">برند / بدنه</th>
                <th className="px-3 py-3 text-start font-medium">قیمت</th>
                <th className="px-3 py-3 text-start font-medium">تخفیف</th>
                <th className="px-3 py-3 text-start font-medium">وضعیت</th>
                <th className="px-3 py-3 text-end font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredCars.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-sm text-muted">
                    {cars.length === 0
                      ? "هیچ خودرویی در موجودی نیست. با دکمهٔ «افزودن خودرو» شروع کنید."
                      : "خودرویی با این جستجو پیدا نشد."}
                  </td>
                </tr>
              ) : (
                filteredCars.map((car) => (
                  <tr key={car.slug} className="align-middle">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <CarImage
                          src={car.image}
                          alt={car.name}
                          sizes="64px"
                          className="h-11 w-16 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{car.name}</p>
                          <p className="truncate text-[11px] text-faint" dir="ltr">
                            {car.slug}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-mist-300">
                      {brandLabel(car.brand)} • {typeLabel(car.type)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatPrice(car.price)}</td>
                    <td className="px-3 py-3">
                      {car.discount > 0 ? (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                          {faNumber(car.discount)}٪
                        </span>
                      ) : (
                        <span className="text-[11px] text-faint">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px]",
                          car.featured
                            ? "bg-success/12 text-success"
                            : "bg-white/5 text-muted",
                        )}
                      >
                        {car.featured ? "ویژه" : "عادی"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {deleteSlug === car.slug ? (
                        <div className="flex items-center justify-end gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleDeleteCar(car)}
                            disabled={deletingSlug === car.slug}
                            className="font-bold text-danger disabled:opacity-50"
                          >
                            {deletingSlug === car.slug ? "در حال حذف…" : "حذف"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteSlug(null)}
                            disabled={deletingSlug === car.slug}
                            className="text-muted disabled:opacity-50"
                          >
                            لغو
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (!canManage) {
                                denyManage();
                                return;
                              }
                              setEditingCar(car);
                              setFormOpen(true);
                            }}
                            aria-label={`ویرایش ${car.name}`}
                            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-text"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteSlug(car.slug)}
                            aria-label={`حذف ${car.name}`}
                            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              رزروها و درخواست‌های تست درایو
              <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-bold text-primary">
                {faNumber(reservationsTotal)}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              هر درخواستی که از سایت ثبت شود، با کد پیگیری اینجا نمایش داده می‌شود.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
              <input
                value={reservationQuery}
                onChange={(event) => {
                  setReservationQuery(event.target.value);
                  setReservationOffset(0);
                }}
                placeholder="جستجو در رزروها"
                aria-label="جستجو در رزروها"
                className="h-9 w-full rounded-lg border border-line bg-ink-800 ps-8 pe-3 text-xs placeholder:text-faint focus:border-primary/60 focus:outline-none sm:w-52"
              />
            </div>
            <button
              type="button"
              onClick={exportReservations}
              disabled={reservationsTotal === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-mist-300 transition-colors hover:border-line-strong hover:text-text disabled:opacity-40"
            >
              <Download className="size-3.5" />
              CSV
            </button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-3 text-start font-medium">کد</th>
                <th className="px-3 py-3 text-start font-medium">نوع</th>
                <th className="px-3 py-3 text-start font-medium">خودرو</th>
                <th className="px-3 py-3 text-start font-medium">مشتری</th>
                <th className="px-3 py-3 text-start font-medium">تاریخ / تحویل</th>
                <th className="px-3 py-3 text-end font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {reservationsLoading && reservations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-sm text-muted">
                    <Loader2 className="me-2 inline size-4 animate-spin text-primary" />
                    در حال بارگذاری رزروها…
                  </td>
                </tr>
              ) : reservations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-sm text-muted">
                    {reservationQuery.trim()
                      ? "رزروی با این جستجو پیدا نشد."
                      : "هنوز رزروی ثبت نشده است. از صفحهٔ خودروها یک رزرو آزمایشی ثبت کنید."}
                  </td>
                </tr>
              ) : (
                reservations.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-3 text-xs text-primary" dir="ltr">
                      <button
                        type="button"
                        onClick={() => copyId(item.id)}
                        aria-label={`کپی کد پیگیری ${item.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-mono transition-colors hover:bg-primary/10"
                      >
                        {item.id}
                        {copiedId === item.id ? (
                          <Check className="size-3 text-success" />
                        ) : (
                          <Copy className="size-3 opacity-40" />
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5",
                          item.type === "reserve"
                            ? "bg-primary/12 text-primary"
                            : "bg-white/5 text-mist-300",
                        )}
                      >
                        {item.type === "reserve" ? "رزرو خرید" : "تست درایو"}
                      </span>
                    </td>
                    <td className="px-3 py-3">{item.carName}</td>
                    <td className="px-3 py-3 text-xs">
                      <p className="font-medium text-mist-200">{item.customerName}</p>
                      <p className="text-faint" dir="ltr">
                        {item.customerContact}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-xs text-mist-300">
                      <p>{formatDateFa(item.preferredDate)}</p>
                      <p className="text-faint">{item.fulfillment}</p>
                    </td>
                    <td className="px-3 py-3">
                      {deleteReservationId === item.id ? (
                        <div className="flex items-center justify-end gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleDeleteReservation(item.id)}
                            className="font-bold text-danger"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteReservationId(null)}
                            className="text-muted"
                          >
                            لغو
                          </button>
                        </div>
                      ) : (
                        <div className="text-end">
                          <button
                            type="button"
                            onClick={() => setDeleteReservationId(item.id)}
                            aria-label={`حذف رزرو ${item.id}`}
                            className="ms-auto grid size-9 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager
          total={reservationsTotal}
          limit={RESERVATION_PAGE_SIZE}
          offset={reservationOffset}
          loading={reservationsLoading}
          onOffset={setReservationOffset}
        />
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              پیام‌های مشتریان
              <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-bold text-primary">
                {faNumber(messagesTotal)}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-muted">پیام‌های فرم تماس و خبرنامه، از جدید به قدیم.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
              <input
                value={messageQuery}
                onChange={(event) => {
                  setMessageQuery(event.target.value);
                  setMessageOffset(0);
                }}
                placeholder="جستجو در پیام‌ها"
                aria-label="جستجو در پیام‌ها"
                className="h-9 w-full rounded-lg border border-line bg-ink-800 ps-8 pe-3 text-xs placeholder:text-faint focus:border-primary/60 focus:outline-none sm:w-52"
              />
            </div>
            <button
              type="button"
              onClick={exportMessages}
              disabled={messagesTotal === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-mist-300 transition-colors hover:border-line-strong hover:text-text disabled:opacity-40"
            >
              <Download className="size-3.5" />
              CSV
            </button>
          </div>
        </div>

        {messagesLoading && messages.length === 0 ? (
          <div className="mt-4 rounded-xl border border-line bg-surface-2 px-4 py-10 text-center text-sm text-muted">
            <Loader2 className="me-2 inline size-4 animate-spin text-primary" />
            در حال بارگذاری پیام‌ها…
          </div>
        ) : messages.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-line bg-surface-2 px-4 py-10 text-center text-sm text-muted">
            {messageQuery.trim()
              ? "پیامی با این جستجو پیدا نشد."
              : "هنوز پیامی از فرم تماس دریافت نشده است."}
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {messages.map((message) => (
              <li key={message.id} className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{message.name}</p>
                    <p className="mt-0.5 text-[11px] text-faint" dir="ltr">
                      {message.email}
                      {message.phone ? ` • ${message.phone}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-faint">
                    <span>{message.createdAt}</span>
                    {deleteMessageId === message.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(message.id)}
                          className="font-bold text-danger"
                        >
                          حذف
                        </button>
                        <button type="button" onClick={() => setDeleteMessageId(null)}>
                          لغو
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteMessageId(message.id)}
                        aria-label={`حذف پیام ${message.name}`}
                        className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-line break-words text-sm leading-7 text-mist-300">
                  {message.message}
                </p>
              </li>
            ))}
          </ul>
        )}
        <Pager
          total={messagesTotal}
          limit={MESSAGE_PAGE_SIZE}
          offset={messageOffset}
          loading={messagesLoading}
          onOffset={setMessageOffset}
        />
      </section>

      <CarFormDialog
        open={formOpen}
        car={editingCar}
        onOpenChange={(next) => {
          setFormOpen(next);
          if (!next) setEditingCar(null);
        }}
        onSaved={() => {
          setFormOpen(false);
          setEditingCar(null);
        }}
      />
    </div>
  );
}
