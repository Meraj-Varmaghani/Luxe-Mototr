import type { Metadata } from "next";
import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";
import { Container } from "@/components/ui/layout-bits";
import { POLICY_DATE_FA, POLICY_DATE_ISO, POLICY_VERSION_FA } from "@/lib/policy";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "قوانین و مقررات",
  description:
    "شرایط استفاده از سایت لوکس موتورز؛ ثبت درخواست رزرو و تست درایو، قیمت‌ها، ودیعه، نگهداری داده‌ها و شرایط تحویل خودرو.",
  alternates: { canonical: "/terms" },
};

const POLICY_VERSION = "۱٫۱";

const SECTIONS = [
  {
    title: "۱. پذیرش قوانین",
    body: "با استفاده از سایت لوکس موتورز یا ثبت درخواست رزرو، تست درایو و پیام تماس، این قوانین را می‌پذیرید. اگر با هر بند موافق نیستید، لطفاً از ثبت درخواست خودداری کنید.",
  },
  {
    title: "۲. درخواست، نه قرارداد",
    body: "ثبت رزرو، تست درایو یا پیام در سایت یک درخواست است و به‌تنهایی قرارداد خرید یا اجاره ایجاد نمی‌کند. درخواست روی سرور نمایشگاه ذخیره می‌شود و تیم فروش برای تأیید موجودی، زمان و شرایط با شما تماس می‌گیرد. قرارداد فقط پس از کارشناسی خودرو و با امضای سند کتبی طرفین منعقد می‌شود.",
  },
  {
    title: "۳. قیمت‌ها و موجودی",
    body: "قیمت‌های نمایش‌داده‌شده به تومان و بر اساس آخرین به‌روزرسانی موجودی است. هنگام ثبت درخواست، قیمت همان لحظه همراه درخواست ذخیره می‌شود تا مبنای پیگیری مشخص باشد. قیمت نهایی پس از کارشناسی خودرو، بررسی سابقه و توافق طرفین در قرارداد کتبی ثبت می‌شود و ممکن است با قیمت روز ثبت درخواست تفاوت داشته باشد.",
  },
  {
    title: "۴. رزرو و ودیعه",
    body: "مبلغ ودیعهٔ رزرو، مدت نگه‌داشتن خودرو و شرایط استرداد پیش از هر پرداخت به‌صورت کتبی به شما اعلام می‌شود و پس از تأیید درخواست، پرداخت حضوری یا با هماهنگی تیم فروش انجام می‌گیرد. هیچ پرداختی در این سایت دریافت نمی‌شود.",
  },
  {
    title: "۵. تست درایو",
    body: "تست درایو با گواهینامهٔ معتبر و امضای فرم مسئولیت انجام می‌شود. راننده باید دارای گواهینامهٔ متناسب با خودرو و حداقل ۲۱ سال سن باشد. زمان تست درایو پس از ثبت درخواست و تأیید تیم فروش قطعی می‌شود.",
  },
  {
    title: "۶. حریم خصوصی و نگهداری داده‌ها",
    body: `با ثبت هر فرم، با سیاست حریم خصوصی نسخهٔ ${POLICY_VERSION_FA} (${POLICY_DATE_FA}) موافقت می‌کنید. اطلاعات تماس و متن درخواست روی سرور نمایشگاه نگهداری می‌شود و طبق همان سیاست حداکثر ۳۶۵ روز می‌ماند. برای دیدن، اصلاح یا حذف اطلاعات، از صفحهٔ تماس یا ایمیل نمایشگاه استفاده کنید.`,
  },
  {
    title: "۷. مالکیت محتوا",
    body: "متن‌ها، عکس‌ها، لوگو و طراحی این سایت متعلق به لوکس موتورز است و بازنشر آن بدون اجازهٔ کتبی مجاز نیست.",
  },
  {
    title: "۸. تغییر قوانین",
    body: "لوکس موتورز می‌تواند این قوانین را به‌روزرسانی کند. نسخهٔ معتبر همیشه همین صفحه با نسخه و تاریخ مشخص است و تغییرات از تاریخ انتشار همان نسخه اعمال می‌شود.",
  },
];

export default function TermsPage() {
  return (
    <Container className="max-w-3xl py-12 lg:py-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-primary">اطلاعات حقوقی</p>
      <h1 className="mt-2 text-3xl font-black sm:text-4xl">قوانین و مقررات</h1>
      <p className="mt-3 text-sm leading-7 text-muted">
        شرایط استفاده از خدمات {SITE.name}؛ از ثبت درخواست تا تحویل خودرو.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-surface px-4 py-3 text-xs text-mist-300">
        <span className="font-semibold text-text">نسخهٔ {POLICY_VERSION}</span>
        <span aria-hidden="true" className="text-faint">
          |
        </span>
        <span>تاریخ انتشار: {POLICY_DATE_FA}</span>
        <span dir="ltr" className="text-mist-300">
          {POLICY_DATE_ISO}
        </span>
      </div>

      <div className="mt-8 space-y-6">
        {SECTIONS.map((section) => (
          <section key={section.title} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="text-base font-bold text-text">{section.title}</h2>
            <p className="mt-2 text-sm leading-7 text-mist-300">{section.body}</p>
          </section>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-2">
        <Link href="/privacy" className={buttonStyles({ variant: "secondary" })}>
          حریم خصوصی
        </Link>
        <Link href="/contact" className={buttonStyles({ variant: "ghost" })}>
          سؤال دارم
        </Link>
      </div>
    </Container>
  );
}
