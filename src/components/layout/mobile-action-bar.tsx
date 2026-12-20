"use client";

import { CalendarCheck, Car, PhoneCall } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBooking } from "@/components/booking/booking-provider";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

const telHref = `tel:${SITE.phone.replace(/[^\d+]/g, "")}`;

/**
 * Persistent mobile action bar: the three things a visitor on a phone
 * actually needs within thumb reach. Hidden on desktop and in the admin area.
 */
export function MobileActionBar() {
  const pathname = usePathname();
  const { openBooking } = useBooking();

  if (pathname.startsWith("/admin") || pathname.startsWith("/login")) return null;

  return (
    <nav
      aria-label="دسترسی سریع موبایل"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-[1fr_1.5fr_1fr] items-stretch gap-1 px-2 py-1.5">
        <a
          href={telHref}
          className="flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium text-mist-300 transition-colors active:bg-white/5"
        >
          <PhoneCall className="size-5" />
          تماس
        </a>

        <button
          type="button"
          onClick={() => openBooking({ mode: "test-drive" })}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-2 text-xs font-bold text-primary-fg transition-opacity active:opacity-80"
        >
          <CalendarCheck className="size-4" />
          رزرو بازدید
        </button>

        <Link
          href="/cars"
          aria-current={pathname === "/cars" ? "page" : undefined}
          className={cn(
            "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-colors active:bg-white/5",
            pathname === "/cars" ? "text-primary" : "text-mist-300",
          )}
        >
          <Car className="size-5" />
          خودروها
        </Link>
      </div>
    </nav>
  );
}
