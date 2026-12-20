import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin/admin-dashboard";

export const metadata: Metadata = {
  title: "پنل مدیریت",
  description: "داشبورد مدیریت موجودی، رزروها و پیام‌های لوکس موتورز.",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminDashboard />;
}
