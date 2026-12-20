"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, CheckCircle2, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createContext, useContext } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { brandLabel, type Reservation, type ReservationType } from "@/lib/cars";
import { effectivePrice, formatDateFa, formatPrice, monthlyPayment, todayISO } from "@/lib/format";
import { isContactPhoneInput } from "@/lib/phone";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

type BookingRequest = { slug?: string; mode?: ReservationType };

type BookingContextValue = {
  openBooking: (request?: BookingRequest) => void;
  closeBooking: () => void;
  isOpen: boolean;
};

const BookingContext = createContext<BookingContextValue | null>(null);

const bookingSchema = z.object({
  carSlug: z.string().min(1, "یک خودرو انتخاب کنید."),
  customerName: z.string().trim().min(3, "نام و نام خانوادگی را کامل وارد کنید."),
  customerContact: z
    .string()
    .trim()
    .refine(
      (value) =>
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) || isContactPhoneInput(value),
      "شماره تماس یا ایمیل معتبر وارد کنید.",
    ),
  preferredDate: z.string().min(1, "تاریخ مورد نظر را انتخاب کنید."),
  fulfillment: z.string().min(1, "روش تحویل را انتخاب کنید."),
  consent: z.boolean().refine((value) => value === true, "برای ثبت درخواست باید با سیاست حریم خصوصی موافقت کنید."),
  website: z.string().max(200).optional(),
});

type BookingForm = z.infer<typeof bookingSchema>;

const FULFILLMENT: Record<ReservationType, { value: string; label: string }[]> = {
  reserve: [
    { value: "تحویل VIP در نمایشگاه", label: "تحویل VIP در نمایشگاه" },
    { value: "ارسال با خودروبر مسقف", label: "ارسال با خودروبر مسقف به محل شما" },
  ],
  "test-drive": [
    { value: "تست درایو در نمایشگاه", label: "تست درایو در نمایشگاه" },
    { value: "تست درایو در محل شما", label: "تست درایو در محل شما" },
  ],
};

export function BookingProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [request, setRequest] = useState<BookingRequest>({});

  const openBooking = useCallback((next?: BookingRequest) => {
    setRequest(next ?? {});
    setIsOpen(true);
  }, []);

  const closeBooking = useCallback(() => setIsOpen(false), []);

  const value = useMemo(() => ({ openBooking, closeBooking, isOpen }), [openBooking, closeBooking, isOpen]);

  return (
    <BookingContext.Provider value={value}>
      {children}
      <BookingDialog open={isOpen} request={request} onClose={closeBooking} />
    </BookingContext.Provider>
  );
}

export function useBooking(): BookingContextValue {
  const context = useContext(BookingContext);
  if (!context) throw new Error("useBooking must be used inside BookingProvider");
  return context;
}

function BookingDialog({
  open,
  request,
  onClose,
}: {
  open: boolean;
  request: BookingRequest;
  onClose: () => void;
}) {
  const { cars, ready, addReservation } = useLuxe();
  const [mode, setMode] = useState<ReservationType>("reserve");
  const [receipt, setReceipt] = useState<Reservation | null>(null);

  const firstSlug = cars[0]?.slug ?? "";

  const form = useForm<BookingForm>({
    resolver: zodResolver(bookingSchema),
    mode: "onTouched",
    defaultValues: {
      carSlug: firstSlug,
      customerName: "",
      customerContact: "",
      preferredDate: todayISO(),
      fulfillment: FULFILLMENT.reserve[0]?.value ?? "",
      consent: false,
      website: "",
    },
  });

  const { register, handleSubmit, reset, control, formState, setValue } = form;
  const [openedAt, setOpenedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !ready) return;
    const nextMode = request.mode ?? "reserve";
    const fallbackSlug = cars[0]?.slug ?? "";
    const wantedSlug =
      request.slug && cars.some((car) => car.slug === request.slug) ? request.slug : fallbackSlug;
    setMode(nextMode);
    setReceipt(null);
    setOpenedAt(Date.now());
    reset({
      carSlug: wantedSlug,
      customerName: "",
      customerContact: "",
      preferredDate: todayISO(),
      fulfillment: FULFILLMENT[nextMode][0]?.value ?? "",
      consent: false,
      website: "",
    });
  }, [open, ready, request.mode, request.slug, cars, reset]);

  const selectedSlug = useWatch({ control, name: "carSlug" });
  const selectedCar = cars.find((car) => car.slug === selectedSlug) ?? cars[0];
  const price = selectedCar ? effectivePrice(selectedCar.price, selectedCar.discount) : 0;
  const isReserve = mode === "reserve";

  function switchMode(nextMode: ReservationType) {
    setMode(nextMode);
    setValue("fulfillment", FULFILLMENT[nextMode][0]?.value ?? "", { shouldValidate: false });
    setReceipt(null);
  }

  const onSubmit = handleSubmit(async (values) => {
    const record = await addReservation({ ...values, type: mode, startedAt: openedAt ?? undefined });
    if (!record) {
      toast.error("ثبت درخواست انجام نشد. لطفاً چند لحظه بعد دوباره تلاش کنید.");
      return;
    }
    setReceipt(record);
    toast.success(`درخواست شما با کد ${record.id} ثبت شد.`);
  });

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm data-[state=open]:animate-[luxe-fade-in_180ms_ease-out]" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-line bg-surface p-0 shadow-luxe outline-none data-[state=open]:animate-[luxe-modal-in_220ms_ease-out]"
          aria-describedby="booking-description"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line p-5 sm:p-6">
            <div>
              <p className="text-xs font-semibold tracking-[0.2em] text-primary">سرویس ویژه مشتریان</p>
              <Dialog.Title className="mt-1 text-xl font-bold sm:text-2xl">
                {isReserve ? "رزرو خودرو" : "رزرو تست درایو"}
              </Dialog.Title>
              <Dialog.Description id="booking-description" className="mt-1 text-sm text-muted">
                {isReserve
                  ? "با ودیعهٔ قابل استرداد ۱,۰۰۰ دلار، خودرو را تا ۴۸ ساعت برای شما نگه می‌داریم."
                  : "یک جلسهٔ خصوصی ۴۵ دقیقه‌ای با کارشناس همراه، در نمایشگاه یا محل شما."}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="بستن"
              className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-line-strong hover:text-text"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>

          {!ready || cars.length === 0 ? (
            <div className="p-5 sm:p-6" role="status" aria-live="polite">
              {!ready ? (
                <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-sm text-muted">
                  <Loader2 className="size-5 shrink-0 animate-spin text-primary" />
                  در حال بارگذاری موجودی خودروها…
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-line bg-surface-2 p-5 text-center">
                  <p className="font-bold text-text">در حال حاضر خودرویی برای رزرو در موجودی نیست</p>
                  <p className="mt-2 text-sm leading-7 text-muted">
                    موجودی نمایشگاه به‌زودی به‌روزرسانی می‌شود؛ برای هماهنگی با کارشناسان ما تماس
                    بگیرید.
                  </p>
                  <Button onClick={onClose} className="mt-4">
                    بستن
                  </Button>
                </div>
              )}
            </div>
          ) : receipt ? (
            <div className="p-5 sm:p-6">
              <div className="flex items-start gap-3 rounded-2xl border border-success/25 bg-success/10 p-4">
                <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-success" />
                <div>
                  <p className="font-bold text-text">درخواست شما ثبت شد.</p>
                  <p className="mt-1 text-sm text-muted">
                    کارشناسان ما برای هماهنگی نهایی با شما تماس می‌گیرند. کد پیگیری را نگه دارید.
                  </p>
                </div>
              </div>

              <dl className="mt-5 grid gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-sm sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 sm:block">
                  <dt className="text-muted">کد پیگیری</dt>
                  <dd className="font-bold text-primary" dir="ltr">
                    {receipt.id}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 sm:block">
                  <dt className="text-muted">خودرو</dt>
                  <dd className="font-semibold">{receipt.carName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 sm:block">
                  <dt className="text-muted">تاریخ</dt>
                  <dd className="font-semibold">{formatDateFa(receipt.preferredDate)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 sm:block">
                  <dt className="text-muted">روش تحویل</dt>
                  <dd className="font-semibold">{receipt.fulfillment}</dd>
                </div>
              </dl>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={onClose} size="lg">
                  بستن
                </Button>
                <button type="button" onClick={() => setReceipt(null)} className="text-sm text-muted hover:text-text">
                  ثبت درخواست دیگر
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="p-5 sm:p-6" noValidate>
              <div
                className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-2 p-1.5"
                aria-label="نوع درخواست"
              >
                {(
                  [
                    { key: "reserve", label: "رزرو فوری (ودیعه ۱,۰۰۰ دلار)" },
                    { key: "test-drive", label: "رزرو تست درایو" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={mode === tab.key}
                    onClick={() => switchMode(tab.key)}
                    className={cn(
                      "rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm",
                      mode === tab.key
                        ? "bg-primary text-primary-fg shadow-gold"
                        : "text-muted hover:text-text",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="mt-5 flex items-center gap-4 rounded-2xl border border-line bg-surface-2 p-3">
                {selectedCar ? (
                  <CarImage
                    src={selectedCar.image}
                    alt={selectedCar.name}
                    sizes="96px"
                    className="h-16 w-24 shrink-0 rounded-xl object-cover"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate font-bold">{selectedCar?.name ?? "خودروی انتخابی"}</p>
                  <p className="mt-0.5 text-sm text-muted">
                    {formatPrice(price)}
                    {isReserve ? " • ودیعه ۱,۰۰۰ دلار قابل استرداد" : " • جلسهٔ ۴۵ دقیقه‌ای رایگان"}
                  </p>
                  <p className="mt-0.5 text-xs text-faint">
                    قسط تقریبی: {formatPrice(monthlyPayment(price))} در ماه
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                <Field label="خودروی انتخابی" htmlFor="booking-car" error={formState.errors.carSlug?.message}>
                  <select id="booking-car" className={inputClass} {...register("carSlug")}>
                    {cars.map((car) => (
                      <option key={car.slug} value={car.slug}>
                        {car.name} — {formatPrice(effectivePrice(car.price, car.discount))}
                      </option>
                    ))}
                  </select>
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="نام و نام خانوادگی" htmlFor="booking-name" error={formState.errors.customerName?.message}>
                    <input
                      id="booking-name"
                      className={inputClass}
                      placeholder="مثلاً سارا محمدی"
                      autoComplete="name"
                      {...register("customerName")}
                    />
                  </Field>
                  <Field
                    label="شماره تماس یا ایمیل"
                    htmlFor="booking-contact"
                    error={formState.errors.customerContact?.message}
                  >
                    <input
                      id="booking-contact"
                      className={inputClass}
                      placeholder="۰۹۱۲۰۰۰۰۰۰۰ یا name@mail.com"
                      dir="ltr"
                      autoComplete="tel"
                      {...register("customerContact")}
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={isReserve ? "تاریخ ترجیحی تحویل" : "تاریخ تست درایو"}
                    htmlFor="booking-date"
                    error={formState.errors.preferredDate?.message}
                  >
                    <div className="relative">
                      <input
                        id="booking-date"
                        type="date"
                        min={todayISO()}
                        className={cn(inputClass, "pe-10")}
                        {...register("preferredDate")}
                      />
                      <CalendarDays className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
                    </div>
                  </Field>
                  <Field label="روش تحویل" htmlFor="booking-delivery" error={formState.errors.fulfillment?.message}>
                    <select id="booking-delivery" className={inputClass} {...register("fulfillment")}>
                      {FULFILLMENT[mode].map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>

              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
                {...register("website")}
              />

              <div className="mt-5">
                <label htmlFor="booking-consent" className="flex items-start gap-2 text-xs leading-6 text-muted">
                  <input
                    id="booking-consent"
                    type="checkbox"
                    className="mt-1 size-4 accent-primary"
                    {...register("consent")}
                  />
                  <span>
                    با{" "}
                    <Link href="/privacy" className="text-primary underline underline-offset-2 hover:decoration-2">
                      سیاست حریم خصوصی
                    </Link>{" "}
                    موافقم و می‌دانم اطلاعاتم برای پیگیری درخواست روی سرور شرکت ذخیره می‌شود.
                  </span>
                </label>
                {formState.errors.consent ? (
                  <p className="mt-1 text-xs text-danger" role="alert">
                    {formState.errors.consent.message}
                  </p>
                ) : null}
              </div>

              <Button type="submit" size="lg" className="mt-6 w-full" disabled={formState.isSubmitting}>
                {formState.isSubmitting ? <Loader2 className="size-5 animate-spin" /> : null}
                {isReserve ? "ثبت رزرو با ودیعه ۱,۰۰۰ دلاری" : "ثبت زمان تست درایو"}
              </Button>
              <p className="mt-3 text-center text-xs leading-6 text-faint">
                درخواست شما روی سرور نمایشگاه ثبت می‌شود و در این مرحله پرداختی انجام نمی‌شود؛ تیم
                فروش برای هماهنگی زمان با شما تماس می‌گیرد.
                {selectedCar ? ` برند: ${brandLabel(selectedCar.brand)}` : ""}
              </p>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-ink-800 px-3.5 text-sm text-text placeholder:text-faint focus:border-primary/60 focus:outline-none";

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium text-mist-300">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}


