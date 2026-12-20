import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "ورود مدیر",
  description: "ورود به پنل مدیریت موجودی و رزروهای لوکس موتورز.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return <LoginForm />;
}
