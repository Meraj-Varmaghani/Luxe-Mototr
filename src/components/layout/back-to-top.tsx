"use client";

import { ArrowUp } from "lucide-react";

export function BackToTop() {
  function scrollToTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      className="group inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-primary"
    >
      <ArrowUp className="size-3.5 transition-transform group-hover:-translate-y-0.5" />
      بازگشت به بالا
    </button>
  );
}
