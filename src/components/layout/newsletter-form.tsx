"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Mail, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { cn } from "@/lib/utils";

const newsletterSchema = z.object({
  email: z.string().trim().email("ایمیل معتبر وارد کنید."),
});

type NewsletterValues = z.infer<typeof newsletterSchema>;

/** Double opt-in: nothing is sent until the address owner clicks the emailed link. */
export function NewsletterForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewsletterValues>({
    resolver: zodResolver(newsletterSchema),
    mode: "onTouched",
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const response = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: values.email }),
      });

      if (response.status === 503) {
        toast.error("سرویس ایمیل نمایشگاه هنوز فعال نشده است؛ فعلاً عضویت در خبرنامه ممکن نیست.");
        return;
      }
      if (!response.ok) {
        toast.error("ثبت ایمیل ممکن نشد؛ آدرس را بررسی کنید و دوباره تلاش کنید.");
        return;
      }

      setSentTo(values.email.trim().toLowerCase());
      toast.success("لینک تأیید برایتان فرستاده شد.");
    } catch {
      toast.error("ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید.");
    }
  });

  if (sentTo) {
    return (
      <div
        role="status"
        className="flex items-start gap-2 rounded-xl border border-success/25 bg-success/10 px-3.5 py-2.5 text-xs text-success sm:text-sm"
      >
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
        <span>
          یک ایمیل تأیید به <span dir="ltr">{sentTo}</span> فرستادیم. برای تکمیل عضویت روی لینک آن بزنید؛ تا
          آن زمان ایمیلی نمی‌فرستیم.
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="w-full">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Mail className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            {...register("email")}
            type="email"
            dir="ltr"
            autoComplete="email"
            placeholder="you@example.com"
            aria-label="ایمیل برای دریافت خبرنامه"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "newsletter-error" : undefined}
            className={cn(
              "h-11 w-full rounded-xl border border-line bg-ink-800 ps-10 pe-3 text-sm text-text placeholder:text-faint focus:border-primary/60 focus:outline-none",
              errors.email && "border-danger/60",
            )}
          />
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          عضویت
        </button>
      </div>
      {errors.email ? (
        <p id="newsletter-error" role="alert" className="mt-1.5 text-[11px] text-danger">
          {errors.email.message}
        </p>
      ) : null}
      <p className="mt-1.5 text-[11px] leading-5 text-faint">
        عضویت با تأیید ایمیل کامل می‌شود؛ هر زمان بخواهید با یک کلیک لغو می‌کنید.{" "}
        <Link href="/privacy" className="text-primary underline underline-offset-2 hover:decoration-2">
          سیاست حریم خصوصی
        </Link>
      </p>
    </form>
  );
}
