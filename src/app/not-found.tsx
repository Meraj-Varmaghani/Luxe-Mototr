import { ArrowLeft, Compass, Home, Search } from "lucide-react";
import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";
import { Container } from "@/components/ui/layout-bits";

const POPULAR = [
  { slug: "bmw-m4", label: "BMW M4 Competition" },
  { slug: "ferrari-488", label: "Ferrari 488 GTB" },
  { slug: "mercedes-amg-gt", label: "Mercedes-AMG GT 63" },
];

export default function NotFound() {
  return (
    <Container className="flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <span className="grid size-20 place-items-center rounded-3xl border border-line bg-surface text-primary">
        <Compass className="size-9" />
      </span>
      <p className="mt-6 text-sm font-semibold tracking-[0.2em] text-primary">خطای ۴۰۴</p>
      <h1 className="mt-2 text-3xl font-black">این صفحه پیدا نشد</h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-muted">
        ممکن است آدرس اشتباه باشد یا صفحه جابه‌جا شده باشد. از کلکسیون خودروها شروع کنید.
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/" className={buttonStyles()}>
          <Home className="size-4" />
          صفحهٔ اصلی
        </Link>
        <Link href="/cars" className={buttonStyles({ variant: "secondary" })}>
          <Search className="size-4" />
          جستجو در خودروها
        </Link>
      </div>

      <div className="mt-10 w-full max-w-md rounded-2xl border border-line bg-surface p-4">
        <p className="text-xs font-semibold text-mist-200">شاید دنبال یکی از این‌ها بودید:</p>
        <ul className="mt-2 divide-y divide-line text-sm">
          {POPULAR.map((car) => (
            <li key={car.slug}>
              <Link
                href={`/cars/${car.slug}`}
                className="flex items-center justify-between gap-3 py-2.5 text-muted transition-colors hover:text-primary"
              >
                {car.label}
                <ArrowLeft className="size-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Container>
  );
}
