"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Heart, LayoutDashboard, Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { GarageDialog } from "@/components/garage/garage-dialog";
import { buttonStyles } from "@/components/ui/button";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "خانه" },
  { href: "/cars", label: "خودروها" },
  { href: "/about", label: "درباره ما" },
  { href: "/contact", label: "تماس با ما" },
];

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { garage, isAdmin } = useLuxe();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    setSearchOpen(false);
    setMenuOpen(false);
    router.push(term ? `/cars?search=${encodeURIComponent(term)}` : "/cars");
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      <header
        className={cn(
          "sticky top-0 z-40 border-b border-line/80 bg-bg/85 backdrop-blur-xl transition-shadow",
          scrolled && "shadow-[0_10px_30px_-20px_rgba(0,0,0,0.9)]",
        )}
      >
        <div className="mx-auto flex h-[72px] w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link href="/" className="group flex shrink-0 items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-primary/35 bg-primary/10 text-sm font-extrabold tracking-tighter text-primary transition-colors group-hover:bg-primary/15">
              LM
            </span>
            <span className="leading-tight">
              <span className="block text-[15px] font-extrabold tracking-tight text-text">لوکس موتورز</span>
              <span className="block text-[9px] font-semibold tracking-[0.32em] text-faint" dir="ltr">
                LUXE MOTORS
              </span>
            </span>
            <span className="sr-only">، صفحه اصلی</span>
          </Link>

          <nav aria-label="ناوبری اصلی" className="hidden items-center gap-1 lg:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={cn(
                  "relative rounded-full px-4 py-2 text-sm font-medium transition-colors",
                  isActive(link.href)
                    ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
                    : "text-mist-300 hover:bg-white/5 hover:text-text",
                )}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="جستجوی خودرو"
              className="grid size-10 place-items-center rounded-xl text-mist-300 transition-colors hover:bg-white/5 hover:text-text"
            >
              <Search className="size-5" />
            </button>

            <button
              type="button"
              onClick={() => setGarageOpen(true)}
              aria-label={`گاراژ شخصی، ${garage.length} خودرو`}
              className="relative grid size-10 place-items-center rounded-xl text-mist-300 transition-colors hover:bg-white/5 hover:text-text"
            >
              <Heart className="size-5" />
              {garage.length > 0 ? (
                <span className="absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold leading-5 text-primary-fg">
                  {garage.length.toLocaleString("fa-IR")}
                </span>
              ) : null}
            </button>

            <Link
              href={isAdmin ? "/admin" : "/login"}
              className={buttonStyles({ size: "sm", className: "hidden sm:inline-flex" })}
            >
              {isAdmin ? (
                <>
                  <LayoutDashboard className="size-4" />
                  داشبورد
                </>
              ) : (
                "ورود"
              )}
            </Link>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="باز کردن منو"
              className="grid size-10 place-items-center rounded-xl text-mist-300 transition-colors hover:bg-white/5 hover:text-text lg:hidden"
            >
              <Menu className="size-5" />
            </button>
          </div>
        </div>
      </header>

      <GarageDialog open={garageOpen} onOpenChange={setGarageOpen} />

      {/* Search */}
      <Dialog.Root open={searchOpen} onOpenChange={setSearchOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm data-[state=open]:animate-[luxe-fade-in_150ms_ease-out]" />
          <Dialog.Content className="fixed left-1/2 top-[18%] z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 rounded-2xl border border-line bg-surface p-5 shadow-luxe outline-none data-[state=open]:animate-[luxe-modal-in_180ms_ease-out]">
            <Dialog.Title className="text-lg font-bold">جستجوی خودرو</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted">
              نام مدل یا برند را بنویسید؛ مثلاً BMW، فراری یا M4.
            </Dialog.Description>
            <form onSubmit={submitSearch} className="mt-4">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="جستجوی خودرو..."
                  aria-label="عبارت جستجو"
                  className="h-12 w-full rounded-xl border border-line bg-ink-800 ps-10 pe-4 text-sm placeholder:text-faint focus:border-primary/60 focus:outline-none"
                />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {["BMW", "Ferrari", "Mercedes", "کوپه"].map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs text-muted transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    {term}
                  </button>
                ))}
              </div>
              <div className="mt-5 flex gap-2">
                <button type="submit" className={buttonStyles({ className: "flex-1" })}>
                  جستجو
                </button>
                <Dialog.Close className={buttonStyles({ variant: "secondary" })}>انصراف</Dialog.Close>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Mobile menu */}
      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm data-[state=open]:animate-[luxe-fade-in_150ms_ease-out]" />
          <Dialog.Content className="fixed inset-y-0 end-0 z-50 flex h-full w-[86%] max-w-sm flex-col border-s border-line bg-surface p-5 shadow-luxe outline-none data-[state=open]:animate-[luxe-sheet-in_220ms_ease-out]">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-base font-bold">منوی سایت</Dialog.Title>
              <Dialog.Close
                aria-label="بستن منو"
                className="grid size-10 place-items-center rounded-full border border-line text-muted hover:text-text"
              >
                <X className="size-5" />
              </Dialog.Close>
            </div>

            <nav aria-label="ناوبری موبایل" className="mt-8 flex flex-col gap-1">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  aria-current={isActive(link.href) ? "page" : undefined}
                  className={cn(
                    "rounded-xl px-4 py-3 text-base font-medium transition-colors",
                    isActive(link.href)
                      ? "bg-primary/10 text-primary"
                      : "text-mist-200 hover:bg-white/5",
                  )}
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="mt-6 border-t border-line pt-5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setGarageOpen(true);
                }}
                className={buttonStyles({ variant: "secondary", className: "w-full justify-between" })}
              >
                <span className="inline-flex items-center gap-2">
                  <Heart className="size-4" /> گاراژ شخصی
                </span>
                <span className="text-primary">{garage.length.toLocaleString("fa-IR")}</span>
              </button>
              <Link
                href={isAdmin ? "/admin" : "/login"}
                onClick={() => setMenuOpen(false)}
                className={buttonStyles({ className: "mt-2 w-full" })}
              >
                {isAdmin ? "داشبورد مدیریت" : "ورود به پنل"}
              </Link>
            </div>

            <p className="mt-auto pt-6 text-xs leading-6 text-faint">
              نمایشگاه لوکس موتورز، نیویورک — از شنبه تا پنج‌شنبه، ۹ صبح تا ۷ عصر.
            </p>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
