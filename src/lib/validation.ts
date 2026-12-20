import { z } from "zod";
import { isContactPhoneInput, normalizeIranPhone } from "./phone";

/**
 * Contact-form phone. Persian and Arabic digits are the normal input on this
 * site, so the field accepts them (see `isContactPhoneInput`); the browser
 * uses the same rule.
 */

/**
 * Public contact form. The same rules run on the client (for UX) and on the
 * server (authoritative). Never validate only in the browser.
 */
export const contactPayloadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "نام را کامل وارد کنید.")
    .max(80, "نام بیش از حد بلند است."),
  email: z
    .string()
    .trim()
    .max(254, "ایمیل بیش از حد بلند است.")
    .email("ایمیل معتبر وارد کنید.")
    .transform((value) => value.toLowerCase()),
  phone: z
    .string()
    .trim()
    .max(20, "شماره تماس بیش از حد بلند است.")
    .refine(isContactPhoneInput, "شماره تماس معتبر وارد کنید.")
    .default(""),
  subject: z.string().trim().max(120).default(""),
  message: z
    .string()
    .trim()
    .min(10, "پیام باید حداقل ۱۰ کاراکتر باشد.")
    .max(5000, "پیام بیش از حد بلند است."),
  consent: z
    .boolean()
    .refine((value) => value === true, "برای ارسال پیام باید با سیاست حریم خصوصی موافقت کنید."),
  /** Honeypot: humans never see it; bots fill it in. */
  website: z.string().max(200).default(""),
  /** Time-trap: client timestamp when the form was rendered. */
  startedAt: z.coerce.number().int().nonnegative().optional(),
});

export const MIN_FILL_MS = 3_000;
export const MAX_FORM_AGE_MS = 6 * 60 * 60 * 1000;

/** True when a submission is too fast (bot) or too old (replay). */
export function looksAutomated(startedAt: number | undefined): boolean {
  if (!startedAt) return false;
  const elapsed = Date.now() - startedAt;
  return elapsed < MIN_FILL_MS || elapsed > MAX_FORM_AGE_MS;
}

export type ContactPayload = z.infer<typeof contactPayloadSchema>;

export const reservationPayloadSchema = z.object({
  type: z.enum(["reserve", "test-drive"]),
  carSlug: z.string().trim().min(1).max(80),
  /** Legacy clients still send these; the server uses the inventory row instead. */
  carName: z.string().trim().min(1, "نام خودرو را وارد کنید.").max(120).optional(),
  price: z.coerce.number().int().nonnegative().max(100_000_000_000).optional().default(0),
  customerName: z
    .string()
    .trim()
    .min(3, "نام را کامل وارد کنید.")
    .max(80, "نام بیش از حد بلند است."),
  customerContact: z
    .string()
    .trim()
    .min(5, "شماره تماس یا ایمیل را وارد کنید.")
    .max(120, "اطلاعات تماس بیش از حد بلند است."),
  preferredDate: z.string().trim().min(4).max(40),
  fulfillment: z.string().trim().min(1).max(80),
  consent: z
    .boolean()
    .refine((value) => value === true, "برای ثبت درخواست باید با سیاست حریم خصوصی موافقت کنید."),
  website: z.string().max(200).default(""),
  startedAt: z.coerce.number().int().nonnegative().optional(),
});

export type ReservationPayload = z.infer<typeof reservationPayloadSchema>;

export const loginPayloadSchema = z
  .object({
    /** Either phone or email is accepted; phone wins when both are sent. */
    email: z.string().trim().max(254).optional().default(""),
    phone: z
      .string()
      .trim()
      .max(32)
      .optional()
      .default("")
      .refine((value) => value === "" || normalizeIranPhone(value) !== null, "شماره تلفن معتبر نیست."),
    password: z.string().min(1, "رمز عبور را وارد کنید.").max(200),
  })
  .refine((value) => value.email !== "" || value.phone !== "", {
    message: "شماره تلفن یا ایمیل را وارد کنید.",
    path: ["phone"],
  });

export const mfaVerifyPayloadSchema = z.strictObject({
  code: z.string().trim().min(1, "کد تأیید را وارد کنید.").max(32, "کد تأیید بیش از حد بلند است."),
});

export const mfaReauthPayloadSchema = z.strictObject({
  password: z.string().min(1, "رمز عبور فعلی را وارد کنید.").max(200),
});

export const mfaConfirmPayloadSchema = z.strictObject({
  password: z.string().min(1, "رمز عبور فعلی را وارد کنید.").max(200),
  code: z.string().trim().min(1, "کد تأیید را وارد کنید.").max(32, "کد تأیید بیش از حد بلند است."),
});

/** Regenerating recovery codes is credential replacement: password + current TOTP. */
export const mfaRecoveryCodesPayloadSchema = z.strictObject({
  password: z.string().min(1, "رمز عبور فعلی را وارد کنید.").max(200),
  code: z.string().trim().min(1, "کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید.").max(32, "کد تأیید بیش از حد بلند است."),
});
