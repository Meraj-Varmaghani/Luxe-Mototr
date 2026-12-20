import type { Metadata } from "next";
import { BadgeCheck, Gem, Handshake, Lightbulb, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { CtaBand } from "@/components/home/cta";
import { CarImage } from "@/components/ui/car-image";
import { Container, SectionHeading } from "@/components/ui/layout-bits";
import { Reveal } from "@/components/ui/reveal";

export const metadata: Metadata = {
  title: "درباره ما",
  description:
    "داستان، ارزش‌ها و استانداردهای نمایشگاه لوکس موتورز؛ بیش از ۱۵ سال تجربه در خرید و فروش خودروهای لوکس و سوپراسپرت.",
  alternates: { canonical: "/about" },
};

const values = [
  {
    icon: Gem,
    title: "کیفیت",
    text: "هر خودرو پیش از ورود به کلکسیون، کارشناسی ۱۵۰ نقطه‌ای می‌شود؛ از موتور و گیربکس تا کوچک‌ترین جزئیات کابین.",
  },
  {
    icon: Handshake,
    title: "اعتماد",
    text: "قیمت نهایی از ابتدا مشخص است و گزارش کامل در اختیار شما قرار می‌گیرد. بدون هزینهٔ پنهان و بدون شرط‌های مبهم.",
  },
  {
    icon: Lightbulb,
    title: "نوآوری",
    text: "رزرو آنلاین، محاسبهٔ لحظه‌ای اقساط و پیگیری دیجیتال پروندهٔ خرید، تجربهٔ خرید خودروی لوکس را ساده‌تر کرده است.",
  },
];

const timeline = [
  { year: "۱۳۹۰", title: "آغاز راه", text: "با یک نمایشگاه کوچک و تمرکز بر خودروهای کلاسیک و اسپرت." },
  { year: "۱۳۹۶", title: "کلکسیون بین‌المللی", text: "ورود رسمی برندهای آلمانی و ایتالیایی به موجودی نمایشگاه." },
  { year: "۱۴۰۰", title: "فروش آنلاین", text: "راه‌اندازی پلتفرم رزرو آنلاین، تست درایو و محاسبهٔ اقساط." },
  { year: "۱۴۰۴", title: "نمایشگاه جدید", text: "افتتاح سالن اختصاصی تحویل VIP با ظرفیت ۵۰ خودرو." },
];

export default function AboutPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div className="luxe-grid absolute inset-0 opacity-50" aria-hidden />
        <Container className="relative py-14 text-center lg:py-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/8 px-3.5 py-1.5 text-xs text-primary">
            <Sparkles className="size-3.5" /> از ۱۳۹۰ تا امروز
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-h2 font-black leading-tight">
            خودروی استثنایی، برای کسانی که به کمتر از کمال راضی نیستند
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lead leading-8 text-mist-300">
            لوکس موتورز با اشتیاق به خودروهای استثنایی بنیان‌گذاری شد و بیش از یک دهه است که برترین
            خودروهای لوکس و اسپرت جهان را برای رانندگان سخت‌پسند گردآوری می‌کند.
          </p>
        </Container>
      </section>

      <section className="py-14 lg:py-20">
        <Container className="grid items-center gap-10 lg:grid-cols-2">
          <Reveal>
            <div className="overflow-hidden rounded-3xl border border-line bg-surface">
              <CarImage
                src="/images/mercedes-amg-gt.webp"
                alt="سالن نمایش لوکس موتورز"
                sizes="(min-width: 1024px) 50vw, 100vw"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <SectionHeading eyebrow="داستان ما" title="نمایشگاهی که استاندارد را بالا برد" />
            <div className="mt-4 space-y-4 text-sm leading-8 text-mist-300">
              <p>
                همه‌چیز از یک نمایشگاه کوچک شروع شد؛ جایی که تنها معیار پذیرش خودرو، سلامت فنی و
                اصالت آن بود. امروز همان معیار سخت‌گیرانه، پشت هر خودرویی است که در سالن ما پارک
                می‌کند.
              </p>
              <p>
                تیم ما شامل کارشناسان فنی، مشاوران فروش و متخصصان مالی است تا از اولین بازدید تا
                تحویل کلید، یک مسیر روشن و بدون استرس برای شما بسازند. اگر خودروی مورد نظرتان در
                موجودی نباشد، با شبکهٔ تأمین‌کنندگان بین‌المللی آن را پیدا می‌کنیم.
              </p>
            </div>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                { icon: BadgeCheck, text: "کارشناسی مستقل و گزارش مکتوب" },
                { icon: ShieldCheck, text: "ضمانت اصالت و تعویض ۷ روزه" },
                { icon: Truck, text: "تحویل مسقف و بیمه‌شده" },
                { icon: Handshake, text: "مشاورهٔ اختصاصی و بدون تعهد" },
              ].map((item) => (
                <li
                  key={item.text}
                  className="flex items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs text-mist-300"
                >
                  <item.icon className="mt-0.5 size-4 shrink-0 text-primary" />
                  {item.text}
                </li>
              ))}
            </ul>
          </Reveal>
        </Container>
      </section>

      <section className="py-16 lg:py-20">
        <Container>
          <Reveal>
            <SectionHeading
              eyebrow="ارزش‌های ما"
              title="سه اصلی که هرگز تغییر نمی‌کند"
              description="این اصول در انتخاب خودرو، قیمت‌گذاری و رفتار تیم ما با شما دیده می‌شود."
              align="center"
            />
          </Reveal>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {values.map((value, index) => (
              <Reveal key={value.title} delay={index * 0.07}>
                <div className="h-full rounded-2xl border border-line bg-surface p-6">
                  <span className="grid size-12 place-items-center rounded-xl border border-primary/20 bg-primary/8 text-primary">
                    <value.icon className="size-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{value.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted">{value.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-t border-line py-16 lg:py-20">
        <Container>
          <Reveal>
            <SectionHeading eyebrow="مسیر ما" title="یک دهه و اندی، در چهار ایستگاه" />
          </Reveal>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {timeline.map((item, index) => (
              <li key={item.year} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-primary" dir="ltr">
                    {item.year}
                  </span>
                  <span className="text-2xl font-black text-white/10">{index + 1}</span>
                </div>
                <h3 className="mt-3 text-sm font-bold">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-6 text-muted">{item.text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <CtaBand />
    </>
  );
}
