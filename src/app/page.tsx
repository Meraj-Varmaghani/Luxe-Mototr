import type { Metadata } from "next";
import { BadgeCheck, Calculator, Gauge, Search, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { CtaBand } from "@/components/home/cta";
import { FeaturedCars } from "@/components/home/featured";
import { Hero } from "@/components/home/hero";
import { Container, SectionHeading } from "@/components/ui/layout-bits";
import { Reveal } from "@/components/ui/reveal";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const brands = ["BMW", "MERCEDES-BENZ", "FERRARI", "PORSCHE", "AUDI", "LAND ROVER"];

const steps = [
  {
    icon: Search,
    title: "بررسی و مقایسه",
    text: "خودروهای محبوب را در گاراژ ذخیره کنید، مشخصات فنی را کنار هم ببینید و قیمت‌ها را مقایسه کنید.",
  },
  {
    icon: Gauge,
    title: "تست درایو خصوصی",
    text: "زمان دلخواه خود را برای تست رانندگی در نمایشگاه یا محل مورد نظرتان رزرو کنید.",
  },
  {
    icon: Calculator,
    title: "اقساط شفاف",
    text: "پیش‌پرداخت و مدت بازپرداخت را تنظیم کنید و قسط ماهانه را همان لحظه، بدون هزینهٔ پنهان ببینید.",
  },
  {
    icon: Truck,
    title: "تحویل VIP در محل",
    text: "با ودیعهٔ قابل استرداد رزرو کنید و خودرو را بیمه‌شده، با خودروبر مسقف تا درب منزل تحویل بگیرید.",
  },
];

export default function HomePage() {
  return (
    <>
      <Hero />

      <section aria-label="برندهای موجود" className="border-b border-line bg-surface/30">
        <Container className="flex flex-col items-center gap-5 py-7 lg:flex-row lg:justify-between">
          <p className="text-center text-[11px] font-medium tracking-[0.2em] text-faint lg:text-start">
            نمایندگی منتخب برندهای
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
            {brands.map((brand) => (
              <li
                key={brand}
                dir="ltr"
                className="text-sm font-bold tracking-[0.14em] text-mist-500 transition-colors hover:text-mist-300"
              >
                {brand}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <FeaturedCars />

      <section className="border-y border-line bg-surface/40 py-16 lg:py-20">
        <Container>
          <Reveal>
            <SectionHeading
              eyebrow="فرایند خرید"
              title="تجربهٔ خرید آسان و مطمئن"
              description="از انتخاب خودرو تا تحویل کلید، هر مرحله برای آرامش و شفافیت کامل طراحی شده است."
              align="center"
            />
          </Reveal>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <Reveal key={step.title} delay={index * 0.06}>
                <div className="group h-full rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-primary/30">
                  <div className="flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-xl border border-line bg-surface-2 text-primary transition-colors group-hover:border-primary/30">
                      <step.icon className="size-5" />
                    </span>
                    <span className="text-2xl font-black text-white/10">
                      {(index + 1).toLocaleString("fa-IR", { minimumIntegerDigits: 2 })}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted">{step.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-16 lg:py-20">
        <Container>
          <div className="grid gap-10 lg:grid-cols-[1fr_1.05fr] lg:items-center">
            <Reveal>
              <SectionHeading
                eyebrow="چرا لوکس موتورز"
                title="خرید خودروی لوکس، بدون ریسک و ابهام"
                description="هر خودرو پیش از عرضه، کارشناسی ۱۵۰ نقطه‌ای می‌شود و گزارش کامل آن به شما تحویل داده می‌شود. قیمت نهایی از ابتدا مشخص است؛ نه هزینهٔ پنهان، نه شرط‌های مبهم."
              />
              <ul className="mt-6 space-y-3">
                {[
                  { icon: BadgeCheck, text: "گزارش کارشناسی کامل و شفاف برای هر خودرو" },
                  { icon: ShieldCheck, text: "ضمانت تعویض ۷ روزه و بیمهٔ تحویل" },
                  { icon: Truck, text: "ارسال مسقف و بیمه‌شده به سراسر کشور" },
                ].map((item) => (
                  <li key={item.text} className="flex items-start gap-3 text-sm text-mist-300">
                    <item.icon className="mt-0.5 size-5 shrink-0 text-primary" />
                    {item.text}
                  </li>
                ))}
              </ul>
            </Reveal>

            <Reveal delay={0.08}>
              <div className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 sm:p-8">
                <div
                  className="absolute -end-16 -top-16 size-56 rounded-full bg-primary/10 blur-3xl"
                  aria-hidden
                />
                <div className="relative">
                  <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary">
                    <Sparkles className="size-3.5" /> نمونهٔ محاسبهٔ اقساط
                  </p>
                  <p className="mt-5 text-sm text-muted">BMW M4 Competition</p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-line bg-surface-2 p-3">
                      <p className="text-[11px] text-faint">پیش‌پرداخت ۲۰٪</p>
                      <p className="mt-1 text-sm font-bold">۲۴,۰۰۰ دلار</p>
                    </div>
                    <div className="rounded-xl border border-line bg-surface-2 p-3">
                      <p className="text-[11px] text-faint">مدت بازپرداخت</p>
                      <p className="mt-1 text-sm font-bold">۶۰ ماه</p>
                    </div>
                  </div>
                  <div className="mt-4 rounded-2xl border border-primary/20 bg-primary/8 p-4">
                    <p className="text-xs text-mist-300">قسط ماهانه تقریبی</p>
                    <p className="mt-1 text-2xl font-black text-primary">۱,۸۱۸ دلار</p>
                    <p className="mt-1 text-[11px] text-faint">نرخ سالانه ۵.۹٪ • بدون هزینهٔ پنهان</p>
                  </div>
                  <p className="mt-4 text-xs leading-6 text-faint">
                    در صفحهٔ هر خودرو می‌توانید پیش‌پرداخت و مدت را تغییر دهید و قسط را لحظه‌ای ببینید.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

      <CtaBand />
    </>
  );
}
