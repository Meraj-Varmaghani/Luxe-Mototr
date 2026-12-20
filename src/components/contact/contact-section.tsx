"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Mail, MapPin, Phone, Send } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CarImage } from "@/components/ui/car-image";
import { Container } from "@/components/ui/layout-bits";
import { useLuxe } from "@/lib/store";
import { isContactPhoneInput } from "@/lib/phone";
import { cn } from "@/lib/utils";

const contactSchema = z.object({
  name: z.string().trim().min(3, "نام و نام خانوادگی را کامل وارد کنید."),
  email: z.string().trim().email("ایمیل معتبر وارد کنید."),
  phone: z.string().trim().refine(isContactPhoneInput, "شماره تماس معتبر وارد کنید."),
  message: z.string().trim().min(10, "پیام باید حداقل ۱۰ کاراکتر باشد."),
  consent: z.boolean().refine((value) => value === true, "برای ارسال پیام باید با سیاست حریم خصوصی موافقت کنید."),
  // Honeypot: hidden from humans, filled by bots.
  website: z.string().max(200).optional(),
});

type ContactFormValues = z.infer<typeof contactSchema>;

export function ContactForm() {
  const params = useSearchParams();
  const carName = params.get("car");
  const verified = params.get("verified");
  const { addMessage } = useLuxe();
  const [sent, setSent] = useState<{ id: string; pending: boolean } | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  // Timestamp for the server-side time-trap. Captured after mount (and after
  // "send another") instead of during render, keeping the component pure.
  useEffect(() => {
    setStartedAt(Date.now());
  }, [sent]);

  const verifyNotice =
    verified === "1"
      ? { tone: "success" as const, text: "ایمیل شما تأیید شد و پیام برای کارشناسان ما ارسال شد." }
      : verified === "already"
        ? { tone: "success" as const, text: "این ایمیل قبلاً تأیید شده است." }
        : verified === "expired"
          ? { tone: "danger" as const, text: "لینک تأیید منقضی شده است. لطفاً دوباره پیام بفرستید." }
          : verified === "invalid"
            ? { tone: "danger" as const, text: "لینک تأیید معتبر نیست." }
            : null;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      message: carName ? `سلام، دربارهٔ ${carName} سؤال دارم و مایل به دریافت اطلاعات بیشتر هستم.` : "",
      consent: false,
      website: "",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    const result = await addMessage({
      name: values.name,
      email: values.email,
      phone: values.phone,
      subject: carName ? `سؤال دربارهٔ ${carName}` : "تماس از سایت",
      message: values.message,
      consent: values.consent,
      website: values.website,
      startedAt: startedAt ?? undefined,
    });
    if (!result) {
      toast.error("ارسال پیام انجام نشد. لطفاً چند لحظه بعد دوباره تلاش کنید.");
      return;
    }
    const pending = result.status === "pending_verification";
    setSent({ id: result.record.id, pending });
    toast.success(pending ? "پیام ثبت شد؛ برای تکمیل، ایمیل خود را تأیید کنید." : "پیام شما ثبت شد. به‌زودی پاسخ می‌دهیم.");
    reset({ name: "", email: "", phone: "", message: "", consent: false, website: "" });
  });

  if (sent) {
    return (
      <div className="rounded-3xl border border-success/25 bg-success/10 p-6 text-center sm:p-8">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-success/15 text-success">
          <CheckCircle2 className="size-7" />
        </span>
        <h2 className="mt-4 text-xl font-bold">{sent.pending ? "یک قدم مانده" : "پیام شما ثبت شد"}</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-7 text-mist-300">
          {sent.pending
            ? "لینک تأیید به ایمیل شما ارسال شد. با کلیک روی آن، پیام برای کارشناسان ما ارسال می‌شود. اگر ایمیلی ندیدید، پوشهٔ هرزنامه را هم ببینید."
            : "کارشناسان ما در ساعات کاری (شنبه تا پنج‌شنبه، ۹ صبح تا ۷ عصر) پاسخ می‌دهند."}{" "}
          کد پیگیری:{" "}
          <span className="font-bold text-success" dir="ltr">
            {sent.id}
          </span>
        </p>
        <Button variant="secondary" className="mt-5" onClick={() => setSent(null)}>
          ارسال پیام دیگر
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
      <h2 className="text-xl font-bold">ارسال پیام</h2>
      <p className="mt-1 text-sm text-muted">فرم را پر کنید؛ در اولین فرصت پاسخ می‌دهیم.</p>

      {verifyNotice ? (
        <p
          role="status"
          className={cn(
            "mt-4 rounded-xl border px-4 py-3 text-xs leading-6",
            verifyNotice.tone === "success"
              ? "border-success/25 bg-success/10 text-success"
              : "border-danger/25 bg-danger/10 text-danger",
          )}
        >
          {verifyNotice.text}
        </p>
      ) : null}

      <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="نام و نام خانوادگی" htmlFor="name" error={errors.name?.message}>
            <input
              id="name"
              autoComplete="name"
              placeholder="نام کامل شما"
              className={inputClass}
              {...register("name")}
            />
          </Field>
          <Field label="ایمیل" htmlFor="email" error={errors.email?.message}>
            <input
              id="email"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder="you@example.com"
              className={inputClass}
              {...register("email")}
            />
          </Field>
        </div>

        <Field label="شماره تماس (اختیاری)" htmlFor="phone" error={errors.phone?.message}>
          <input
            id="phone"
            type="tel"
            dir="ltr"
            autoComplete="tel"
            placeholder="09120000000"
            className={inputClass}
            {...register("phone")}
          />
        </Field>

        <Field label="پیام شما" htmlFor="message" error={errors.message?.message}>
          <textarea
            id="message"
            rows={5}
            placeholder="درباره کدام خودرو یا خدمت سؤال دارید؟"
            className={cn(inputClass, "h-auto py-3 leading-7")}
            {...register("message")}
          />
        </Field>

        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
          {...register("website")}
        />

        <div>
          <label htmlFor="consent" className="flex items-start gap-2 text-xs leading-6 text-muted">
            <input
              id="consent"
              type="checkbox"
              className="mt-1 size-4 accent-primary"
              {...register("consent")}
            />
            <span>
              با{" "}
              <Link href="/privacy" className="text-primary underline underline-offset-2 hover:decoration-2">
                سیاست حریم خصوصی
              </Link>{" "}
              (نسخهٔ ۱۵ دسامبر ۲۰۲۶) موافقم و می‌دانم نام، ایمیل، شماره تماس و متن پیامم برای
              پاسخ‌گویی روی سرور نمایشگاه ذخیره می‌شود.
            </span>
          </label>
          {errors.consent ? (
            <p className="mt-1 text-xs text-danger" role="alert">
              {errors.consent.message}
            </p>
          ) : null}
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          ارسال پیام
        </Button>
        <p className="text-center text-[11px] leading-5 text-faint">
          اطلاعات شما فقط برای پاسخ‌گویی استفاده می‌شود و روی سرور شرکت ذخیره می‌شود؛ جزئیات در سیاست
          حریم خصوصی.
        </p>
      </form>
    </div>
  );
}

export function ContactSection() {
  return (
    <Container className="py-8 lg:py-12">
      <nav aria-label="مسیر صفحه" className="text-xs text-faint">
        <Link href="/" className="transition-colors hover:text-primary">
          خانه
        </Link>
        <span className="mx-2">/</span>
        <span className="text-mist-300">تماس با ما</span>
      </nav>

      <div className="mt-5 max-w-2xl">
        <h1 className="text-h2 font-black">تماس با ما</h1>
        <p className="mt-2 text-sm leading-7 text-muted">
          برای بازدید حضوری، مشاورهٔ خرید یا هماهنگی تست درایو، از راه‌های زیر با ما در ارتباط باشید.
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-base font-bold">اطلاعات نمایشگاه</h2>
            <ul className="mt-4 space-y-4 text-sm">
              <li className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <MapPin className="size-4" />
                </span>
                <span>
                  <span className="block text-xs text-faint">آدرس</span>
                  <span className="mt-0.5 block leading-6 text-mist-200">
                    نیویورک، خیابان پنجم، پلاک ۱۲۰
                  </span>
                </span>
              </li>
              <li className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Phone className="size-4" />
                </span>
                <span>
                  <span className="block text-xs text-faint">تلفن</span>
                  <a
                    href="tel:+1123456789"
                    dir="ltr"
                    className="mt-0.5 block text-mist-200 transition-colors hover:text-primary"
                  >
                    +1 123 456 789
                  </a>
                </span>
              </li>
              <li className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Mail className="size-4" />
                </span>
                <span>
                  <span className="block text-xs text-faint">ایمیل</span>
                  <a
                    href="mailto:info@luxemotors.com"
                    dir="ltr"
                    className="mt-0.5 block text-mist-200 transition-colors hover:text-primary"
                  >
                    info@luxemotors.com
                  </a>
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-base font-bold">ساعات کاری</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">شنبه تا پنج‌شنبه</dt>
                <dd className="font-semibold">۹:۰۰ تا ۱۹:۰۰</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">جمعه</dt>
                <dd className="font-semibold text-faint">تعطیل</dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-line pt-3 text-[11px] leading-5 text-faint">
              بازدید خارج از ساعت کاری با هماهنگی قبلی امکان‌پذیر است.
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <CarImage
              src="/images/bmw-m4.webp"
              alt="نمایشگاه لوکس موتورز"
              sizes="(min-width: 1024px) 34vw, 100vw"
              className="h-44 w-full object-cover"
            />
            <div className="p-4">
              <p className="text-xs leading-6 text-muted">
                پارکینگ اختصاصی مشتریان و سالن تحویل VIP در محل نمایشگاه.
              </p>
            </div>
          </div>
        </div>

        <ContactForm />
      </div>

      <section aria-labelledby="faq-title" className="mt-14">
        <h2 id="faq-title" className="text-xl font-bold">
          سؤال‌های پرتکرار
        </h2>
        <div className="mt-4 space-y-2">
          {[
            {
              q: "برای تست درایو باید هزینه‌ای پرداخت کنم؟",
              a: "خیر، تست درایو خصوصی رایگان است. فقط برای رزرو خرید، ودیعهٔ قابل استرداد ۱,۰۰۰ دلار دریافت می‌شود که در صورت انصراف کامل بازگردانده می‌شود.",
            },
            {
              q: "خودرو با چه روشی تحویل داده می‌شود؟",
              a: "می‌توانید در نمایشگاه تحویل بگیرید یا با خودروبر مسقف و بیمه‌شده به سراسر کشور ارسال شود. زمان تحویل معمولاً ۴۸ ساعت است.",
            },
            {
              q: "امکان معاوضهٔ خودروی فعلی من وجود دارد؟",
              a: "بله. پس از کارشناسی رایگان، ارزش خودروی شما تعیین و به‌صورت تهاتر در قیمت خودروی جدید لحاظ می‌شود.",
            },
            {
              q: "شرایط اقساط چگونه است؟",
              a: "پیش‌پرداخت از ۱۰٪ تا ۵۰٪ و مدت بازپرداخت ۳۶ تا ۷۲ ماه است. در صفحهٔ هر خودرو می‌توانید قسط ماهانه را محاسبه کنید.",
            },
          ].map((item) => (
            <details
              key={item.q}
              className="group rounded-xl border border-line bg-surface px-4 py-3 open:border-primary/25"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-mist-200">
                {item.q}
                <span className="text-primary transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2.5 border-t border-line pt-2.5 text-sm leading-7 text-muted">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </section>
    </Container>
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
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-mist-200">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
