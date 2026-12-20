"use client";

import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/layout-bits";
import { useLuxe } from "@/lib/store";
import { cn } from "@/lib/utils";

export function LoginForm() {
  const router = useRouter();
  const { login, verifyMfa, isAdmin, ready } = useLuxe();
  const [step, setStep] = useState<"credentials" | "mfa">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (ready && isAdmin) router.replace("/admin");
  }, [ready, isAdmin, router]);

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("شماره تلفن یا ایمیل و رمز عبور را وارد کنید.");
      return;
    }
    setPending(true);
    const result = await login(username, password);
    setPending(false);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    if (result.status === "mfa") {
      setStep("mfa");
      setCode("");
      setUseRecovery(false);
      return;
    }
    toast.success("خوش آمدید.");
    router.push("/admin");
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!code.trim()) {
      setError(useRecovery ? "کد بازیابی را وارد کنید." : "کد تأیید ۶ رقمی را وارد کنید.");
      return;
    }
    setPending(true);
    const result = await verifyMfa(code);
    setPending(false);
    if (!result.ok) {
      if (result.code === "mfa_expired") {
        setStep("credentials");
        setCode("");
        setPassword("");
        setUseRecovery(false);
        setError(result.message);
        return;
      }
      setError(result.message);
      return;
    }
    toast.success("خوش آمدید.");
    router.push("/admin");
  }

  function backToCredentials() {
    setStep("credentials");
    setCode("");
    setError("");
    setUseRecovery(false);
  }

  return (
    <Container className="flex min-h-[calc(100dvh-72px)] items-center justify-center py-12">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-surface shadow-luxe lg:grid-cols-2">
        <div className="relative hidden flex-col justify-between overflow-hidden border-e border-line p-8 lg:flex">
          <div className="luxe-grid absolute inset-0 opacity-60" aria-hidden />
          <div className="absolute -bottom-20 -start-20 size-64 rounded-full bg-primary/10 blur-3xl" aria-hidden />
          <div className="relative">
            <span className="grid size-12 place-items-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
              <ShieldCheck className="size-6" />
            </span>
            <h2 className="mt-5 text-2xl font-black leading-relaxed">
              پنل مدیریت
              <br />
              <span className="text-gold-gradient">لوکس موتورز</span>
            </h2>
            <p className="mt-3 max-w-xs text-sm leading-7 text-mist-300">
              موجودی خودروها، رزروها، تست‌درایوها و پیام‌های مشتریان را از یک‌جا مدیریت کنید.
            </p>
          </div>
          <ul className="relative mt-8 space-y-2 text-xs text-muted">
            {["افزودن و ویرایش خودرو با تصویر", "پیگیری رزروها و کد رهگیری", "مشاهدهٔ پیام‌های تماس"].map(
              (item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-primary" />
                  {item}
                </li>
              ),
            )}
          </ul>
        </div>

        <div className="p-6 sm:p-8">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary">
            <ArrowRight className="size-3.5 rotate-180" />
            بازگشت به سایت
          </Link>

          {step === "credentials" ? (
            <>
              <h1 className="mt-5 text-2xl font-black">ورود به پنل مدیریت</h1>
              <p className="mt-1 text-sm text-muted">برای ادامه، اطلاعات حساب مدیر را وارد کنید.</p>

              <form onSubmit={submitCredentials} className="mt-6 space-y-4" noValidate>
                <div>
                  <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-mist-200">
                    شماره تلفن یا ایمیل
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
                    <input
                      id="username"
                      type="tel"
                      autoComplete="username"
                      autoFocus
                      value={username}
                      onChange={(event) => {
                        setUsername(event.target.value);
                        setError("");
                      }}
                      placeholder="شماره تلفن یا ایمیل"
                      className={cn(inputClass, "ps-10")}
                      dir="ltr"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-mist-200">
                    رمز عبور
                  </label>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setError("");
                      }}
                      placeholder="••••••"
                      className={cn(inputClass, "px-10")}
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "پنهان کردن رمز" : "نمایش رمز"}
                      className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-faint hover:text-text"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {error ? (
                  <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                    {error}
                  </p>
                ) : null}

                <Button type="submit" size="lg" className="w-full" disabled={pending}>
                  {pending ? <Loader2 className="size-4 animate-spin" /> : null}
                  ورود
                </Button>
              </form>
            </>
          ) : (
            <>
              <span className="mt-5 grid size-11 place-items-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
                <KeyRound className="size-5" />
              </span>
              <h1 className="mt-4 text-2xl font-black">تأیید دومرحله‌ای</h1>
              <p className="mt-1 text-sm leading-7 text-muted">
                {useRecovery
                  ? "یکی از کدهای بازیابی خود را وارد کنید. هر کد فقط یک بار قابل استفاده است."
                  : "کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید. این کد هر ۳۰ ثانیه عوض می‌شود."}
              </p>
              <p className="mt-3 truncate text-xs text-faint" dir="ltr">
                {username}
              </p>

              <form onSubmit={submitCode} className="mt-5 space-y-4" noValidate>
                <div>
                  <label htmlFor="mfa-code" className="mb-1.5 block text-sm font-medium text-mist-200">
                    {useRecovery ? "کد بازیابی" : "کد تأیید"}
                  </label>
                  <div className="relative">
                    <ShieldCheck className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
                    <input
                      id="mfa-code"
                      type="text"
                      inputMode={useRecovery ? "text" : "numeric"}
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={useRecovery ? 32 : 6}
                      value={code}
                      onChange={(event) => {
                        setCode(event.target.value);
                        setError("");
                      }}
                      placeholder={useRecovery ? "XXXX-XXXX-XXXX-XXXX" : "••••••"}
                      className={cn(inputClass, "ps-10", !useRecovery && "tracking-[0.4em]")}
                      dir="ltr"
                    />
                  </div>
                </div>

                {error ? (
                  <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                    {error}
                  </p>
                ) : null}

                <Button type="submit" size="lg" className="w-full" disabled={pending}>
                  {pending ? <Loader2 className="size-4 animate-spin" /> : null}
                  تأیید و ورود
                </Button>
              </form>

              <div className="mt-4 flex flex-col items-start gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setUseRecovery((value) => !value);
                    setCode("");
                    setError("");
                  }}
                  className="text-primary hover:underline"
                >
                  {useRecovery
                    ? "ورود با کد تأیید برنامهٔ احراز هویت"
                    : "کد برنامه در دسترس نیست؟ ورود با کد بازیابی"}
                </button>
                <button type="button" onClick={backToCredentials} className="text-muted hover:text-text">
                  بازگشت و ورود مجدد
                </button>
              </div>
            </>
          )}

          <p className="mt-5 text-center text-[11px] leading-6 text-faint">
            دسترسی فقط برای حساب‌های مدیر تعریف‌شده روی سرور است. اطلاعات مشتریان در مرورگر ذخیره
            نمی‌شود.
          </p>
        </div>
      </div>
    </Container>
  );
}

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-ink-800 px-3.5 text-sm text-text placeholder:text-faint focus:border-primary/60 focus:outline-none";
