import { BadgeCheck, Camera, Clock, Mail, MapPin, MessageCircle, Phone, Play, Send, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { BackToTop } from "@/components/layout/back-to-top";
import { NewsletterForm } from "@/components/layout/newsletter-form";
import { Container } from "@/components/ui/layout-bits";
import { SITE, hasAddress, hasEmail, hasHours, hasPhone } from "@/lib/site";

const QUICK_LINKS = [
  { href: "/", label: "خانه" },
  { href: "/cars", label: "همه خودروها" },
  { href: "/about", label: "درباره ما" },
  { href: "/contact", label: "تماس با ما" },
  { href: "/admin", label: "پنل مدیریت" },
];

const SERVICES = [
  "کارشناسی ۱۵۰ نقطه‌ای",
  "فروش نقدی و اقساطی",
  "تست درایو خصوصی",
  "ارسال به سراسر کشور",
  "معاوضه خودروی شما",
];

const TRUST = [
  { icon: ShieldCheck, label: "ضمانت بازگشت ۷ روزه" },
  { icon: BadgeCheck, label: "کارشناسی فنی مستند" },
  { icon: Truck, label: "تحویل مسقف و بیمه‌شده" },
];

const SOCIALS = [
  { href: (process.env.NEXT_PUBLIC_INSTAGRAM_URL ?? "").trim(), label: "اینستاگرام لوکس موتورز", icon: Camera },
  { href: (process.env.NEXT_PUBLIC_TELEGRAM_URL ?? "").trim(), label: "تلگرام لوکس موتورز", icon: Send },
  { href: (process.env.NEXT_PUBLIC_YOUTUBE_URL ?? "").trim(), label: "یوتیوب لوکس موتورز", icon: Play },
  { href: (process.env.NEXT_PUBLIC_WHATSAPP_URL ?? "").trim(), label: "واتس‌اپ لوکس موتورز", icon: MessageCircle },
].filter((social) => social.href !== "");

const telHref = `tel:${SITE.phone.replace(/[^\d+]/g, "")}`;

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line bg-surface/60">
      <div className="border-b border-line">
        <Container className="flex flex-col gap-5 py-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-md">
            <h2 className="text-base font-bold">خودروی تازه رسیده را اول ببینید</h2>
            <p className="mt-1 text-xs leading-6 text-muted sm:text-sm">
              خبر خودروهای تازه و تخفیف‌های واقعی، فقط پس از تأیید ایمیل خودتان. هر زمان بخواهید لغو می‌کنید.
            </p>
          </div>
          <div className="w-full max-w-md">
            <NewsletterForm />
          </div>
        </Container>
      </div>

      <Container className="grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Link href="/" className="inline-flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-primary/35 bg-primary/10 text-sm font-extrabold text-primary">
              LM
            </span>
            <span className="leading-tight">
              <span className="block text-base font-extrabold">لوکس موتورز</span>
              <span className="block text-[9px] font-semibold tracking-[0.32em] text-faint" dir="ltr">
                LUXE MOTORS
              </span>
            </span>
            <span className="sr-only">، صفحه اصلی</span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-7 text-muted">
            کلکسیونی دست‌چین از خودروهای لوکس و سوپراسپرت، با قیمت‌گذاری شفاف، کارشناسی ۱۵۰ نقطه‌ای و
            تحویل VIP.
          </p>

          <ul className="mt-5 space-y-2">
            {TRUST.map((item) => (
              <li key={item.label} className="flex items-center gap-2 text-[11px] text-mist-300">
                <item.icon className="size-3.5 shrink-0 text-primary/80" />
                {item.label}
              </li>
            ))}
          </ul>
        </div>

        <nav aria-labelledby="footer-quick">
          <h2 id="footer-quick" className="text-sm font-bold text-text">
            دسترسی سریع
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {QUICK_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="text-muted transition-colors hover:text-primary">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-bold text-text">خدمات</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-muted">
            {SERVICES.map((service) => (
              <li key={service}>{service}</li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-bold text-text">تماس با ما</h2>
          <ul className="mt-4 space-y-3 text-sm text-muted">
            {hasAddress ? (
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary/80" />
                <span>{[SITE.address.city, SITE.address.street].filter(Boolean).join("، ")}</span>
              </li>
            ) : null}
            {hasPhone ? (
              <li className="flex items-center gap-2.5">
                <Phone className="size-4 shrink-0 text-primary/80" />
                <a href={telHref} className="transition-colors hover:text-primary" dir="ltr">
                  {SITE.phone}
                </a>
              </li>
            ) : null}
            {hasEmail ? (
              <li className="flex items-center gap-2.5">
                <Mail className="size-4 shrink-0 text-primary/80" />
                <a href={`mailto:${SITE.email}`} className="transition-colors hover:text-primary" dir="ltr">
                  {SITE.email}
                </a>
              </li>
            ) : null}
            {hasHours ? (
              <li className="flex items-start gap-2.5">
                <Clock className="mt-0.5 size-4 shrink-0 text-primary/80" />
                <span>{SITE.hours}</span>
              </li>
            ) : null}
            {!hasAddress && !hasPhone && !hasEmail ? (
              <li className="flex items-start gap-2.5">
                <Mail className="mt-0.5 size-4 shrink-0 text-primary/80" />
                <Link href="/contact" className="transition-colors hover:text-primary">
                  برای تماس، فرم تماس را پر کنید
                </Link>
              </li>
            ) : null}
          </ul>

          {SOCIALS.length > 0 ? (
            <ul className="mt-5 flex gap-2" aria-label="شبکه‌های اجتماعی">
              {SOCIALS.map((social) => (
                <li key={social.href}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    className="grid size-9 place-items-center rounded-lg border border-line text-muted transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    <social.icon className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Container>

      <div className="border-t border-line">
        <Container className="flex flex-col items-center justify-between gap-4 py-5 text-xs text-faint sm:flex-row">
          <p>© ۱۴۰۵ لوکس موتورز. تمامی حقوق محفوظ است.</p>
          <nav aria-label="پیوندهای قانونی" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link href="/terms" className="transition-colors hover:text-primary">
              قوانین و مقررات
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-primary">
              حریم خصوصی
            </Link>
            <BackToTop />
          </nav>
        </Container>
        <Container className="pb-24 text-center text-[11px] leading-6 text-faint lg:pb-6">
          اطلاعات فرم‌ها روی سرور نمایشگاه ذخیره می‌شود؛ جزئیات نگهداری در سیاست حریم خصوصی آمده است.
        </Container>
      </div>
    </footer>
  );
}
