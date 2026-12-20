import { describe, expect, it } from "vitest";
import {
  contactPayloadSchema,
  loginPayloadSchema,
  looksAutomated,
  MAX_FORM_AGE_MS,
  MIN_FILL_MS,
  reservationPayloadSchema,
} from "../validation";

const validContact = {
  name: "مریم رضایی",
  email: "maryam@example.com",
  message: "برای بازدید خودرو وقت می‌خواهم.",
  consent: true,
};

function contactIssues(payload: Record<string, unknown>) {
  const result = contactPayloadSchema.safeParse(payload);
  if (result.success) return { success: true as const, messages: [] as string[] };
  return { success: false as const, messages: result.error.issues.map((issue) => issue.message) };
}

describe("contactPayloadSchema", () => {
  it("accepts a valid submission and applies defaults", () => {
    const result = contactPayloadSchema.safeParse(validContact);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      name: "مریم رضایی",
      email: "maryam@example.com",
      message: "برای بازدید خودرو وقت می‌خواهم.",
      consent: true,
      phone: "",
      subject: "",
      website: "",
    });
  });

  it("trims name, email, subject and message", () => {
    const result = contactPayloadSchema.safeParse({
      ...validContact,
      name: "  مریم رضایی  ",
      email: "  Maryam@Example.COM  ",
      subject: "  سوال  ",
      message: "   برای بازدید خودرو وقت می‌خواهم.   ",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.name).toBe("مریم رضایی");
    expect(result.data.email).toBe("maryam@example.com");
    expect(result.data.subject).toBe("سوال");
    expect(result.data.message).toBe("برای بازدید خودرو وقت می‌خواهم.");
  });

  it("normalises whitespace-only subject to an empty string", () => {
    const result = contactPayloadSchema.safeParse({ ...validContact, subject: "    " });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.subject).toBe("");
  });

  it("rejects a name shorter than three characters after trimming", () => {
    expect(contactIssues({ ...validContact, name: "  اب  " }).messages).toContain(
      "نام را کامل وارد کنید.",
    );
  });

  it("rejects a name longer than eighty characters", () => {
    expect(contactIssues({ ...validContact, name: "ا".repeat(81) }).messages).toContain(
      "نام بیش از حد بلند است.",
    );
  });

  it("accepts a name of exactly eighty characters", () => {
    expect(contactIssues({ ...validContact, name: "ا".repeat(80) }).success).toBe(true);
  });

  it("rejects an invalid email address", () => {
    expect(contactIssues({ ...validContact, email: "not-an-email" }).messages).toContain(
      "ایمیل معتبر وارد کنید.",
    );
  });

  it("accepts spaced and dashed phone numbers", () => {
    for (const phone of ["0912 345 6789", "+98 912 345 6789", "(0912) 345-6789"]) {
      expect(contactIssues({ ...validContact, phone }).success).toBe(true);
    }
  });

  it("rejects a phone number containing letters", () => {
    expect(contactIssues({ ...validContact, phone: "0912-ABC-7890" }).messages).toContain(
      "شماره تماس معتبر وارد کنید.",
    );
  });

  it("accepts Persian and Arabic digits in the contact phone", () => {
    for (const phone of ["۰۹۱۲۳۴۵۶۷۸۹", "٠٩١٢٣٤٥٦٧٨٩", "۰۲۱ ۸۸۷۷ ۱۲۳۴", "+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹"]) {
      expect(contactIssues({ ...validContact, phone }).success).toBe(true);
    }
  });

  it("accepts a landline and rejects a run of digits that is too short or too long", () => {
    expect(contactIssues({ ...validContact, phone: "021-88771234" }).success).toBe(true);
    expect(contactIssues({ ...validContact, phone: "1234567" }).success).toBe(false);
    expect(contactIssues({ ...validContact, phone: "12345678901234" }).success).toBe(false);
  });

  it("rejects a phone number longer than twenty characters", () => {
    expect(contactIssues({ ...validContact, phone: "0".repeat(21) }).messages).toContain(
      "شماره تماس بیش از حد بلند است.",
    );
  });

  it("rejects a message shorter than ten characters", () => {
    expect(contactIssues({ ...validContact, message: "  کوتاه  " }).messages).toContain(
      "پیام باید حداقل ۱۰ کاراکتر باشد.",
    );
  });

  it("accepts a message of exactly ten characters", () => {
    expect(contactIssues({ ...validContact, message: "سلام دنیا!" }).success).toBe(true);
  });

  it("rejects a message longer than five thousand characters", () => {
    expect(contactIssues({ ...validContact, message: "ا".repeat(5001) }).messages).toContain(
      "پیام بیش از حد بلند است.",
    );
  });

  it("requires explicit consent", () => {
    expect(contactIssues({ ...validContact, consent: false }).messages).toContain(
      "برای ارسال پیام باید با سیاست حریم خصوصی موافقت کنید.",
    );
  });

  it("rejects a filled honeypot longer than two hundred characters", () => {
    expect(contactIssues({ ...validContact, website: "x".repeat(201) }).success).toBe(false);
  });

  it("coerces a timestamp string and rejects a non-numeric one", () => {
    const ok = contactPayloadSchema.safeParse({ ...validContact, startedAt: "1700000000000" });
    expect(ok.success && ok.data.startedAt).toBe(1_700_000_000_000);
    expect(contactIssues({ ...validContact, startedAt: "abc" }).success).toBe(false);
    expect(contactIssues({ ...validContact, startedAt: -1 }).success).toBe(false);
    expect(contactIssues({ ...validContact, startedAt: 1.5 }).success).toBe(false);
  });
});

describe("reservationPayloadSchema", () => {
  const validReservation = {
    type: "test-drive",
    carSlug: "bmw-m4",
    carName: "بی‌ام‌و M4",
    customerName: "مریم رضایی",
    customerContact: "09123456789",
    preferredDate: "2026-12-20",
    fulfillment: "showroom",
    consent: true,
  };

  it("accepts a valid test-drive request and defaults the price", () => {
    const result = reservationPayloadSchema.safeParse(validReservation);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.type).toBe("test-drive");
    expect(result.data.price).toBe(0);
    expect(result.data.website).toBe("");
  });

  it("coerces a string price", () => {
    const result = reservationPayloadSchema.safeParse({ ...validReservation, price: "150000" });
    expect(result.success && result.data.price).toBe(150_000);
  });

  it("rejects an unknown request type", () => {
    expect(reservationPayloadSchema.safeParse({ ...validReservation, type: "buy" }).success).toBe(
      false,
    );
  });

  it("rejects a negative or oversized price", () => {
    expect(reservationPayloadSchema.safeParse({ ...validReservation, price: -1 }).success).toBe(false);
    expect(
      reservationPayloadSchema.safeParse({ ...validReservation, price: 100_000_000_001 }).success,
    ).toBe(false);
  });

  it("rejects blank car and customer fields", () => {
    for (const patch of [
      { carSlug: "   " },
      { carName: "   " },
      { customerName: "اب" },
      { customerContact: "1234" },
      { preferredDate: "abc" },
      { fulfillment: "" },
    ]) {
      expect(reservationPayloadSchema.safeParse({ ...validReservation, ...patch }).success).toBe(
        false,
      );
    }
  });

  it("requires consent", () => {
    const result = reservationPayloadSchema.safeParse({ ...validReservation, consent: false });
    expect(result.success).toBe(false);
  });
});

describe("loginPayloadSchema", () => {
  it("accepts an email alone and trims it", () => {
    const result = loginPayloadSchema.safeParse({ email: "  Admin@Example.com ", password: "x" });
    expect(result.success && result.data.email).toBe("Admin@Example.com");
    expect(result.success && result.data.phone).toBe("");
  });

  it("accepts Persian digits in the phone, normalising to a string check", () => {
    expect(loginPayloadSchema.safeParse({ phone: "۰۹۱۲۳۴۵۶۷۸۹", password: "x" }).success).toBe(
      true,
    );
  });

  it("rejects a phone number that is not a valid Iranian mobile", () => {
    const result = loginPayloadSchema.safeParse({ phone: "0812345678", password: "x" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.map((issue) => issue.message)).toContain("شماره تلفن معتبر نیست.");
  });

  it("rejects a submission with neither phone nor email", () => {
    const result = loginPayloadSchema.safeParse({ password: "x" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0]).toMatchObject({
      message: "شماره تلفن یا ایمیل را وارد کنید.",
      path: ["phone"],
    });
  });

  it("rejects an empty password", () => {
    const result = loginPayloadSchema.safeParse({ email: "a@b.co", password: "" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.map((issue) => issue.message)).toContain("رمز عبور را وارد کنید.");
  });
});

describe("looksAutomated", () => {
  it("returns false when no start time was sent", () => {
    expect(looksAutomated(undefined)).toBe(false);
    expect(looksAutomated(0)).toBe(false);
  });

  it("flags a submission faster than the minimum fill time", () => {
    expect(looksAutomated(Date.now() - (MIN_FILL_MS - 1))).toBe(true);
  });

  it("accepts a submission after the minimum fill time", () => {
    expect(looksAutomated(Date.now() - (MIN_FILL_MS + 1_000))).toBe(false);
  });

  it("flags a replay older than six hours", () => {
    expect(looksAutomated(Date.now() - (MAX_FORM_AGE_MS + 1_000))).toBe(true);
  });
});
