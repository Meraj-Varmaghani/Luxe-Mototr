"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus, Loader2, X } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { BODY_TYPE_LABELS, BRAND_LABELS, type Car } from "@/lib/cars";
import {
  CAR_BODY_TYPES,
  CAR_BRANDS,
  DEFAULT_CAR_IMAGE,
  MAX_CAR_PRICE,
  MAX_DESCRIPTION,
  MAX_DISCOUNT,
  MIN_CAR_PRICE,
  type CarDraft,
} from "@/lib/cars-schema";
import { compressImage } from "@/lib/image";
import { CarMutationError, useLuxe } from "@/lib/store";

const carSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "نام خودرو را وارد کنید.")
    .max(80, "نام خودرو حداکثر ۸۰ کاراکتر باشد."),
  brand: z.enum(CAR_BRANDS, "برند را انتخاب کنید."),
  type: z.enum(CAR_BODY_TYPES, "نوع بدنه را انتخاب کنید."),
  price: z
    .string()
    .trim()
    .refine((value) => {
      const price = Number(value);
      return (
        value !== "" &&
        Number.isInteger(price) &&
        price >= MIN_CAR_PRICE &&
        price <= MAX_CAR_PRICE
      );
    }, "قیمت باید عدد صحیح بین ۱٬۰۰۰ تا ۱۰٬۰۰۰٬۰۰۰ دلار باشد."),
  discount: z
    .string()
    .trim()
    .refine((value) => {
      if (value === "") return true;
      const discount = Number(value);
      return Number.isInteger(discount) && discount >= 0 && discount <= MAX_DISCOUNT;
    }, "تخفیف بین ۰ تا ۹۰ باشد."),
  description: z.string().trim().max(MAX_DESCRIPTION, "توضیحات حداکثر ۶۰۰ کاراکتر باشد."),
  featured: z.boolean(),
});

type CarFormValues = z.infer<typeof carSchema>;
type CarFormField = keyof CarFormValues;

const FORM_FIELDS: readonly string[] = ["name", "brand", "type", "price", "discount", "description", "featured"];

/** Saved rows carry a plain string brand; unknown legacy values fall back to the first option. */
function toBrand(value: string | undefined): CarFormValues["brand"] {
  return CAR_BRANDS.find((brand) => brand === value) ?? CAR_BRANDS[0];
}

const DEFAULT_SPECS: Record<string, string> = {
  "حداکثر سرعت": "۲۸۰ کیلومتر بر ساعت",
  "قدرت موتور": "۵۰۰+ اسب بخار",
  "شتاب ۰ تا ۱۰۰": "۳٫۶ ثانیه",
  "پیشرانه": "توئین‌توربو اسپرت",
  "گیربکس": "۸ سرعته اتوماتیک",
};

const DEFAULT_FEATURES = [
  "حالت رانندگی اسپرت",
  "تودوزی چرم",
  "سیستم ناوبری",
  "سنسور پارک",
  "دوربین دید عقب",
];

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("پردازش تصویر ممکن نشد.");
  const header = dataUrl.slice(0, comma);
  const base64 = dataUrl.slice(comma + 1);
  const mime = /^data:([^;]+);base64$/.exec(header)?.[1] ?? "image/webp";
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

class UploadHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "UploadHttpError";
    this.status = status;
  }
}

function uploadCarImage(file: File, onProgress: (percent: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/admin/cars/upload");
    xhr.withCredentials = true;
    xhr.responseType = "json";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      const body = xhr.response as
        | { path?: unknown; error?: { message?: unknown } }
        | null;
      const message =
        typeof body?.error?.message === "string" ? body.error.message : null;
      if (xhr.status === 201 && typeof body?.path === "string") {
        resolve(body.path);
        return;
      }
      reject(new UploadHttpError(message ?? "بارگذاری تصویر روی سرور ممکن نشد.", xhr.status));
    };
    xhr.onerror = () => reject(new Error("ارتباط با سرور برقرار نشد؛ بارگذاری تصویر ممکن نشد."));
    xhr.onabort = () => reject(new Error("بارگذاری تصویر لغو شد."));

    const form = new FormData();
    form.append("file", file, "car.webp");
    xhr.send(form);
  });
}

export function CarFormDialog({
  open,
  car,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  car: Car | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { saveCar, logout } = useLuxe();
  const [image, setImage] = useState("");
  const [imagePending, setImagePending] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<CarFormValues>({
    resolver: zodResolver(carSchema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      brand: "bmw",
      type: "coupe",
      price: "",
      discount: "",
      description: "",
      featured: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    setImage(car?.image ?? "");
    setImagePending(false);
    setUploadPercent(0);
    clearErrors();
    reset({
      name: car?.name ?? "",
      brand: toBrand(car?.brand),
      type: car?.type ?? "coupe",
      price: car ? String(car.price) : "",
      discount: car && car.discount > 0 ? String(car.discount) : "",
      description: car?.description ?? "",
      featured: car?.featured ?? true,
    });
  }, [open, car, reset, clearErrors]);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setImagePending(true);
    setUploadPercent(0);
    try {
      const dataUrl = await compressImage(file);
      const blob = dataUrlToBlob(dataUrl);
      const upload = new File([blob], "car.webp", { type: blob.type || "image/webp" });
      const path = await uploadCarImage(upload, setUploadPercent);
      setImage(path);
      toast.success("تصویر روی سرور بارگذاری شد.");
    } catch (error) {
      if (error instanceof UploadHttpError && error.status === 401) {
        void logout();
      }
      const message =
        error instanceof Error && /[\u0600-\u06FF]/.test(error.message)
          ? error.message
          : "بارگذاری تصویر ممکن نشد؛ فایل JPEG، PNG یا WebP تا ۵ مگابایت انتخاب کنید.";
      toast.error(message);
    } finally {
      setImagePending(false);
      setUploadPercent(0);
      input.value = "";
    }
  }

  const onSubmit = handleSubmit(async (values) => {
    if (imagePending) return;
    const draft: CarDraft = {
      name: values.name,
      brand: values.brand,
      type: values.type,
      price: Number(values.price),
      discount: values.discount === "" ? 0 : Number(values.discount),
      featured: values.featured,
      image,
      description:
        values.description ||
        "خودروی لوکس دست‌چین‌شده با گزارش کارشناسی کامل و آمادهٔ تحویل در نمایشگاه.",
      specs: car?.specs ?? DEFAULT_SPECS,
      features: car?.features ?? DEFAULT_FEATURES,
    };

    try {
      await saveCar(draft, car?.slug);
      toast.success(car ? "تغییرات خودرو ذخیره شد." : "خودروی جدید به موجودی اضافه شد.");
      onSaved();
    } catch (error) {
      if (error instanceof CarMutationError) {
        for (const issue of error.fields) {
          if (FORM_FIELDS.includes(issue.field)) {
            setError(issue.field as CarFormField, { type: "server", message: issue.message });
          }
        }
        const details = Array.from(
          new Set(error.fields.map((issue) => issue.message).filter((message) => message !== error.message)),
        );
        toast.error(
          error.message,
          details.length > 0 ? { description: details.join(" ") } : undefined,
        );
        return;
      }
      toast.error(error instanceof Error ? error.message : "ذخیرهٔ خودرو ممکن نشد.");
    }
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm data-[state=open]:animate-[luxe-fade-in_160ms_ease-out]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-line bg-surface p-5 shadow-luxe outline-none data-[state=open]:animate-[luxe-modal-in_200ms_ease-out] sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-xl font-bold">
                {car ? `ویرایش ${car.name}` : "افزودن خودروی جدید"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-muted">
                اطلاعات روی سرور ذخیره و بلافاصله در سایت و پنل نمایش داده می‌شود.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="بستن"
              className="grid size-10 place-items-center rounded-full border border-line text-muted hover:text-text"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>

          <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="car-name" className="mb-1.5 block text-xs text-muted">
                  نام خودرو (لاتین)
                </label>
                <input
                  id="car-name"
                  className={fieldClass}
                  placeholder="Porsche 911"
                  dir="ltr"
                  {...register("name")}
                />
                {errors.name ? <p className="mt-1 text-xs text-danger">{errors.name.message}</p> : null}
              </div>

              <div>
                <label htmlFor="car-brand" className="mb-1.5 block text-xs text-muted">
                  برند
                </label>
                <select id="car-brand" className={fieldClass} {...register("brand")}>
                  {CAR_BRANDS.map((value) => (
                    <option key={value} value={value}>
                      {BRAND_LABELS[value] ?? value}
                    </option>
                  ))}
                </select>
                {errors.brand ? <p className="mt-1 text-xs text-danger">{errors.brand.message}</p> : null}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="car-type" className="mb-1.5 block text-xs text-muted">
                  نوع بدنه
                </label>
                <select id="car-type" className={fieldClass} {...register("type")}>
                  {CAR_BODY_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {BODY_TYPE_LABELS[value]}
                    </option>
                  ))}
                </select>
                {errors.type ? <p className="mt-1 text-xs text-danger">{errors.type.message}</p> : null}
              </div>
              <div>
                <label htmlFor="car-price" className="mb-1.5 block text-xs text-muted">
                  قیمت (دلار)
                </label>
                <input
                  id="car-price"
                  type="number"
                  min={MIN_CAR_PRICE}
                  max={MAX_CAR_PRICE}
                  step={1000}
                  className={fieldClass}
                  placeholder="150000"
                  dir="ltr"
                  {...register("price")}
                />
                {errors.price ? <p className="mt-1 text-xs text-danger">{errors.price.message}</p> : null}
              </div>
              <div>
                <label htmlFor="car-discount" className="mb-1.5 block text-xs text-muted">
                  تخفیف (٪)
                </label>
                <input
                  id="car-discount"
                  type="number"
                  min={0}
                  max={MAX_DISCOUNT}
                  step={1}
                  className={fieldClass}
                  placeholder="0"
                  dir="ltr"
                  {...register("discount")}
                />
                {errors.discount ? (
                  <p className="mt-1 text-xs text-danger">{errors.discount.message}</p>
                ) : null}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs text-muted">تصویر خودرو</span>
              <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 p-3 sm:flex-row sm:items-center">
                <CarImage
                  src={image || DEFAULT_CAR_IMAGE}
                  alt="پیش‌نمایش تصویر خودرو"
                  sizes="160px"
                  className="h-24 w-full rounded-xl object-cover sm:w-40"
                />
                <div className="flex-1">
                  <label
                    htmlFor="car-image"
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-medium text-mist-200 transition-colors hover:border-primary/50 hover:text-primary"
                  >
                    {imagePending ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                    {imagePending
                      ? uploadPercent > 0
                        ? `بارگذاری ${uploadPercent.toLocaleString("fa-IR")}٪`
                        : "آماده‌سازی تصویر…"
                      : image
                        ? "تغییر تصویر"
                        : "انتخاب تصویر"}
                  </label>
                  <input
                    id="car-image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={imagePending}
                    aria-describedby="car-image-help"
                    onChange={handleFile}
                  />
                  {imagePending ? (
                    <div
                      role="progressbar"
                      aria-label="پیشرفت بارگذاری تصویر"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={uploadPercent}
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-700"
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-200"
                        style={{ width: `${uploadPercent}%` }}
                      />
                    </div>
                  ) : null}
                  <p id="car-image-help" className="mt-2 text-[11px] leading-5 text-faint">
                    عکس پس از انتخاب فشرده و روی سرور بارگذاری می‌شود (JPEG/PNG/WebP، حداکثر ۵ مگابایت).
                    در حالت ویرایش، اگر عکس جدیدی انتخاب نکنید تصویر فعلی حفظ می‌شود.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="car-description" className="mb-1.5 block text-xs text-muted">
                توضیحات
              </label>
              <textarea
                id="car-description"
                rows={3}
                className={fieldClass + " h-auto py-2.5 leading-7"}
                placeholder="توضیح کوتاهی دربارهٔ خودرو..."
                {...register("description")}
              />
              {errors.description ? (
                <p className="mt-1 text-xs text-danger">{errors.description.message}</p>
              ) : null}
            </div>

            <label className="flex items-center gap-2 text-sm text-mist-300">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                {...register("featured")}
              />
              نمایش در بخش «خودروهای ویژه» صفحهٔ اصلی
            </label>

            <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row">
              <Button type="submit" size="lg" className="flex-1" disabled={isSubmitting || imagePending}>
                {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : null}
                {car ? "ذخیره تغییرات" : "افزودن به موجودی"}
              </Button>
              <Dialog.Close
                type="button"
                className="h-12 rounded-xl border border-line px-5 text-sm font-medium text-muted hover:text-text"
              >
                انصراف
              </Dialog.Close>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const fieldClass =
  "h-11 w-full rounded-xl border border-line bg-ink-800 px-3 text-sm text-text placeholder:text-faint focus:border-primary/60 focus:outline-none";
