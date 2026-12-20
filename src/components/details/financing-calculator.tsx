"use client";

import { Calculator, CheckCircle2, ShieldCheck } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { formatPrice, monthlyPayment } from "@/lib/format";

export function FinancingCalculator({ price }: { price: number }) {
  const [downPercent, setDownPercent] = useState(20);
  const [months, setMonths] = useState(60);

  const downCash = Math.round(price * (downPercent / 100));
  const principal = Math.max(0, price - downCash);
  const monthly = monthlyPayment(price, downPercent, months);

  const progress = ((downPercent - 10) / 40) * 100;
  const trackStyle = { "--range-progress": `${progress}%` } as CSSProperties;

  return (
    <section aria-labelledby="financing-title" className="mt-8 rounded-3xl border border-line bg-surface p-5 sm:p-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-primary">
            <Calculator className="size-3.5" /> محاسبهٔ شفاف اقساط
          </p>
          <h2 id="financing-title" className="mt-2 text-xl font-bold">
            تخمین اقساط ماهانه
          </h2>
          <p className="mt-1 text-xs text-muted">نرخ سود سالانه ۵.۹٪ — بدون هزینهٔ پنهان</p>
        </div>
        <div className="rounded-2xl border border-primary/20 bg-primary/8 px-4 py-3 text-start sm:text-end">
          <p className="text-[11px] text-mist-300">قسط ماهانه تقریبی</p>
          <p className="mt-0.5 text-2xl font-black text-primary">{formatPrice(monthly)}</p>
          <p className="text-[10px] text-faint">در ماه</p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr_1fr] lg:items-end">
        <div>
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="down-payment" className="font-medium text-mist-200">
              پیش‌پرداخت
            </label>
            <span className="font-semibold text-primary">
              {downPercent.toLocaleString("fa-IR")}٪ ({formatPrice(downCash)})
            </span>
          </div>
          <input
            id="down-payment"
            type="range"
            min={10}
            max={50}
            step={5}
            value={downPercent}
            onChange={(event) => setDownPercent(Number(event.target.value))}
            aria-valuetext={`${downPercent} درصد`}
            className="range-luxe mt-4"
            style={trackStyle}
          />
          <div className="mt-2 flex justify-between text-[10px] text-faint">
            <span>۱۰٪</span>
            <span>۵۰٪</span>
          </div>
        </div>

        <div>
          <label htmlFor="loan-term" className="mb-2 block text-sm font-medium text-mist-200">
            مدت بازپرداخت
          </label>
          <select
            id="loan-term"
            value={months}
            onChange={(event) => setMonths(Number(event.target.value))}
            className="h-11 w-full rounded-xl border border-line bg-ink-800 px-3 text-sm focus:border-primary/60 focus:outline-none"
          >
            {[36, 48, 60, 72].map((value) => (
              <option key={value} value={value}>
                {value.toLocaleString("fa-IR")} ماهه
              </option>
            ))}
          </select>
          <p className="mt-2 text-[11px] text-faint">۴۸ تا ۷۲ ماه رایج‌ترین گزینه است.</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2 p-4">
          <p className="text-[11px] text-muted">مبلغ تسهیلات</p>
          <p className="mt-1 text-lg font-bold">{formatPrice(principal)}</p>
          <div className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-[11px] leading-5 text-faint">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary/80" />
            پیش‌پرداخت بیشتر، قسط ماهانه را پایین می‌آورد.
          </div>
        </div>
      </div>

      <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-[11px] text-muted">
        {["بدون جریمهٔ بازپرداخت زودهنگام", "امکان تغییر مدت تا روز تحویل", "تأیید اعتبار آنلاین"].map(
          (item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-success" />
              {item}
            </li>
          ),
        )}
      </ul>
    </section>
  );
}


