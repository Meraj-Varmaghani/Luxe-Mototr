"use client";

import { Copy, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/format";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

type MfaStatus = { enabled: boolean; pending: boolean; recoveryCodesRemaining: number };
type Flow = "enroll" | "regen" | "codes" | null;

const fieldClass =
  "h-10 w-full rounded-xl border border-line bg-ink-800 px-3 text-sm text-text placeholder:text-faint focus:border-primary/60 focus:outline-none";

export function MfaSettings() {
  const router = useRouter();
  const { logout } = useLuxe();
  const [reauthRequired, setReauthRequired] = useState(false);
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [flow, setFlow] = useState<Flow>(null);
  const [password, setPassword] = useState("");
  const [secret, setSecret] = useState("");
  const [uri, setUri] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/mfa", { credentials: "include", cache: "no-store" });
      if (!response.ok) return;
      setStatus((await response.json()) as MfaStatus);
    } catch {
      // A network failure leaves the last known status on screen.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  function resetFlow(next: Flow) {
    setFlow(next);
    setPassword("");
    setSecret("");
    setUri("");
    setCode("");
    setRecoveryCodes([]);
    setError("");
  }

  async function postJson<T>(url: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
      if (!response.ok) return { ok: false, message: data?.error?.message ?? "درخواست انجام نشد." };
      return { ok: true, data: data as T };
    } catch {
      return { ok: false, message: "ارتباط با سرور برقرار نشد." };
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!password) {
      setError("رمز عبور فعلی را وارد کنید.");
      return;
    }
    if (flow === "regen" && !code.trim()) {
      setError("کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید.");
      return;
    }
    setBusy(true);
    if (flow === "enroll") {
      const result = await postJson<{ secret: string; otpauthUri: string }>("/api/admin/mfa/enroll", { password });
      setBusy(false);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSecret(result.data.secret);
      setUri(result.data.otpauthUri);
      setCode("");
      return;
    }
    const result = await postJson<{ recoveryCodes: string[] }>("/api/admin/mfa/recovery-codes", { password, code });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRecoveryCodes(result.data.recoveryCodes);
    setPassword("");
    setCode("");
    setFlow("codes");
    void loadStatus();
    toast.success("کدهای بازیابی تازه ساخته شد.");
  }

  async function submitConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!code.trim()) {
      setError("کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید.");
      return;
    }
    setBusy(true);
    const result = await postJson<{ recoveryCodes: string[] }>("/api/admin/mfa/confirm", { password, code });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRecoveryCodes(result.data.recoveryCodes);
    setPassword("");
    setSecret("");
    setUri("");
    setCode("");
    setFlow("codes");
    // The server revoked every session, including this one; the dashboard is
    // no longer authenticated until a fresh two-step login.
    setReauthRequired(true);
    setStatus({ enabled: true, pending: false, recoveryCodesRemaining: result.data.recoveryCodes.length });
    toast.success("ورود دومرحله‌ای فعال شد. برای ادامه دوباره وارد شوید.");
  }

  async function relogin() {
    await logout();
    router.replace("/login");
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} کپی شد.`);
    } catch {
      toast.error("کپی ممکن نشد.");
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-5" aria-label="امنیت ورود">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <ShieldCheck className="size-4 text-primary" /> ورود دومرحله‌ای
          </h2>
          <p className="mt-1 text-xs leading-6 text-muted">
            با فعال بودن این گزینه، پس از وارد کردن رمز عبور یک کد ۶ رقمی از برنامهٔ احراز هویت خواسته
            می‌شود.
          </p>
        </div>
        {status ? (
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-bold",
              status.enabled ? "bg-success/15 text-success" : "bg-warning/15 text-warning",
            )}
          >
            {status.enabled ? "فعال" : "غیرفعال"}
          </span>
        ) : null}
      </div>

      {loading ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-muted">
          <Loader2 className="size-4 animate-spin text-primary" /> در حال بررسی وضعیت…
        </p>
      ) : !status ? (
        <p className="mt-4 text-xs text-danger">دریافت وضعیت ورود دومرحله‌ای ممکن نشد.</p>
      ) : flow === "codes" && recoveryCodes.length > 0 ? (
        <div className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
          <p className="text-xs font-semibold leading-6 text-mist-200">
            کدهای بازیابی — این کدها فقط یک بار نمایش داده می‌شوند. هر کد یک بار قابل استفاده است و جای
            کد برنامهٔ احراز هویت را در ورود می‌گیرد.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" dir="ltr">
            {recoveryCodes.map((item) => (
              <code
                key={item}
                className="rounded-lg border border-line bg-ink-800 px-2.5 py-1.5 text-center font-mono text-xs tracking-wider"
              >
                {item}
              </code>
            ))}
          </div>
          {reauthRequired ? (
            <p className="mt-3 rounded-lg border border-warning/25 bg-warning/10 px-3 py-2 text-xs leading-6 text-warning" role="status">
              همهٔ نشست‌های قبلی این حساب باطل شد. این کدها را ذخیره کنید؛ برای ادامه باید دوباره با کد تأیید وارد شوید.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void copy(recoveryCodes.join("\n"), "کدهای بازیابی")}>
              <Copy className="size-3.5" />
              کپی همه
            </Button>
            {reauthRequired ? (
              <Button size="sm" onClick={() => void relogin()}>
                ذخیره کردم؛ ورود مجدد
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => resetFlow(null)}>
                بستن
              </Button>
            )}
          </div>
        </div>
      ) : status.enabled ? (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-muted">
            کدهای بازیابی باقی‌مانده: <span className="font-bold text-text">{faNumber(status.recoveryCodesRemaining)}</span>
          </p>
          {flow === "regen" ? (
            <form onSubmit={submitPassword} className="space-y-3 rounded-xl border border-line bg-surface-2 p-4" noValidate>
              <label htmlFor="mfa-regen-password" className="block text-xs font-medium text-mist-200">
                برای تولید مجدد کدهای بازیابی، رمز عبور فعلی و کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید.
              </label>
              <input
                id="mfa-regen-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
                className={fieldClass}
                dir="ltr"
              />
              <input
                id="mfa-regen-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  setError("");
                }}
                placeholder="کد ۶ رقمی"
                aria-label="کد ۶ رقمی برنامهٔ احراز هویت"
                className={cn(fieldClass, "max-w-44 tracking-[0.4em]")}
                dir="ltr"
              />
              {error ? (
                <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={busy}>
                  {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  تأیید و تولید کدها
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => resetFlow(null)} disabled={busy}>
                  لغو
                </Button>
              </div>
              <p className="text-[11px] leading-5 text-faint">با تولید کدهای تازه، همهٔ کدهای بازیابی قبلی از اعتبار می‌افتند.</p>
            </form>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => resetFlow("regen")}>
              <KeyRound className="size-3.5" />
              تولید مجدد کدهای بازیابی
            </Button>
          )}
        </div>
      ) : flow === "enroll" && secret ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <p className="text-xs font-semibold text-mist-200">
              این حساب را در برنامهٔ احراز هویت (Google Authenticator، Aegis، 1Password و…) با کلید زیر
              اضافه کنید:
            </p>
            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-2 rounded-lg border border-line bg-ink-800 px-3 py-2">
                <code className="min-w-0 flex-1 break-all font-mono text-xs text-text" dir="ltr">
                  {secret}
                </code>
                <button
                  type="button"
                  onClick={() => void copy(secret, "کلید")}
                  aria-label="کپی کلید"
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:text-text"
                >
                  <Copy className="size-3.5" />
                </button>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-line bg-ink-800 px-3 py-2">
                <code className="min-w-0 flex-1 break-all font-mono text-[10px] leading-5 text-muted" dir="ltr">
                  {uri}
                </code>
                <button
                  type="button"
                  onClick={() => void copy(uri, "نشانی افزودن")}
                  aria-label="کپی نشانی افزودن"
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:text-text"
                >
                  <Copy className="size-3.5" />
                </button>
              </div>
            </div>
          </div>
          <form onSubmit={submitConfirm} className="space-y-3" noValidate>
            <label htmlFor="mfa-enroll-code" className="block text-xs font-medium text-mist-200">
              کد ۶ رقمی نمایش‌داده‌شده در برنامه را وارد کنید.
            </label>
            <input
              id="mfa-enroll-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setError("");
              }}
              placeholder="••••••"
              className={cn(fieldClass, "max-w-44 tracking-[0.4em]")}
              dir="ltr"
            />
            {error ? (
              <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                تأیید و فعال‌سازی
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => resetFlow(null)} disabled={busy}>
                لغو
              </Button>
            </div>
          </form>
        </div>
      ) : flow === "enroll" ? (
        <form onSubmit={submitPassword} className="mt-4 space-y-3 rounded-xl border border-line bg-surface-2 p-4" noValidate>
          <label htmlFor="mfa-enroll-password" className="block text-xs font-medium text-mist-200">
            برای شروع فعال‌سازی، رمز عبور فعلی خود را وارد کنید.
          </label>
          <input
            id="mfa-enroll-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError("");
            }}
            className={fieldClass}
            dir="ltr"
          />
          {error ? (
            <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              ادامه
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => resetFlow(null)} disabled={busy}>
              لغو
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="rounded-xl border border-warning/25 bg-warning/10 px-3 py-2 text-xs leading-6 text-warning">
            ورود دومرحله‌ای هنوز فعال نشده است. برای محافظت از داده‌های مشتریان، آن را همین حالا فعال کنید.
          </p>
          <Button size="sm" onClick={() => resetFlow("enroll")}>
            <ShieldCheck className="size-3.5" />
            فعال‌سازی ورود دومرحله‌ای
          </Button>
        </div>
      )}
    </section>
  );
}
