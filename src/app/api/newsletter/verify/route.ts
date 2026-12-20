import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { htmlPage } from "@/lib/html-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Subscriber = { id: string; status: string; token_expires_at: string | null };

/** Confirmation link from the newsletter email: single use, 48 hours. */
export function GET(request: Request): Response {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!token) {
    return htmlPage("لینک نامعتبر", "<p>این لینک کامل نیست. از ایمیل دریافتی دوباره استفاده کنید.</p>", 400);
  }

  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const db = getDb();
  const row = db
    .prepare("SELECT id, status, token_expires_at FROM newsletter_subscribers WHERE token_hash = ?")
    .get(hash) as Subscriber | undefined;

  if (!row) {
    return htmlPage(
      "لینک نامعتبر",
      "<p>این لینک معتبر نیست یا قبلاً استفاده شده است. اگر هنوز عضو نشده‌اید، دوباره از سایت ثبت‌نام کنید.</p>",
      400,
    );
  }

  if (row.status === "confirmed") {
    return htmlPage("قبلاً تأیید شده", "<p>عضویت این ایمیل قبلاً تأیید شده است. ممنون که همراه ما هستید.</p>");
  }

  if (!row.token_expires_at || Date.parse(row.token_expires_at) <= Date.now()) {
    return htmlPage(
      "لینک منقضی شده",
      "<p>اعتبار این لینک تمام شده است. لطفاً دوباره از سایت ثبت‌نام کنید تا لینک تازه بفرستیم.</p>",
      410,
    );
  }

  db.prepare(
    "UPDATE newsletter_subscribers SET status = 'confirmed', confirmed_at = ?, updated_at = ? WHERE id = ?",
  ).run(new Date().toISOString(), new Date().toISOString(), row.id);

  return htmlPage(
    "عضویت شما تأیید شد",
    "<p>از این به بعد خبر خودروهای تازه و تخفیف‌ها را برایتان می‌فرستیم. هر ایمیل یک لینک لغو عضویت دارد.</p>",
  );
}
