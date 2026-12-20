import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { htmlPage } from "@/lib/html-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One-click unsubscribe, valid for the life of the address. */
export function GET(request: Request): Response {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!token) {
    return htmlPage("لینک نامعتبر", "<p>این لینک کامل نیست. از ایمیل دریافتی دوباره استفاده کنید.</p>", 400);
  }

  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const db = getDb();
  const row = db
    .prepare("SELECT id FROM newsletter_subscribers WHERE token_hash = ?")
    .get(hash) as { id: string } | undefined;

  if (!row) {
    return htmlPage(
      "لینک نامعتبر",
      "<p>این لینک معتبر نیست. اگر ایمیل ناخواسته دریافت می‌کنید، از صفحهٔ تماس به ما اطلاع دهید.</p>",
      400,
    );
  }

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ? WHERE id = ?",
  ).run(now, row.id);

  return htmlPage(
    "عضویت لغو شد",
    "<p>ایمیل شما از فهرست خبرنامه حذف شد و دیگر خبرنامه‌ای دریافت نمی‌کنید.</p>",
  );
}
