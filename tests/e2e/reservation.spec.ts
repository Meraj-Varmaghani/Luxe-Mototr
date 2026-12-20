import { expect, test } from "@playwright/test";
import { SALES_EMAIL, priceFa, queryOne } from "./helpers";

type ReservationRow = {
  id: string;
  type: string;
  car_slug: string;
  car_name: string;
  price: number;
  customer_name: string;
  customer_contact: string;
  preferred_date: string;
  status: string;
};

const FORM_FILL_MS = 3_200; // server time-trap requires 3 seconds between open and submit

test.describe("reservations from a car page", () => {
  test("reserve flow shows the server car and stores server name and price", async ({ page }) => {
    await page.goto("/cars/ferrari-488");
    await expect(page.getByRole("heading", { level: 1, name: "Ferrari 488 GTB" })).toBeVisible();

    await page.getByRole("button", { name: /رزرو فوری \(ودیعه/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "رزرو خودرو" })).toBeVisible();
    await expect(page.locator("#booking-car")).toHaveValue("ferrari-488");
    await expect(dialog.getByText(priceFa(198000)).first()).toBeVisible();
    await expect(dialog.getByText("Ferrari 488 GTB").first()).toBeVisible();

    await page.waitForTimeout(FORM_FILL_MS);
    await page.locator("#booking-name").fill("E2E Reservation UI");
    await page.locator("#booking-contact").fill("09121112233");
    await page.locator("#booking-consent").check();
    await page.getByRole("button", { name: /ثبت رزرو با ودیعه/ }).click();

    await expect(dialog.getByText("درخواست شما ثبت شد.")).toBeVisible();
    await expect(dialog.getByText("Ferrari 488 GTB").first()).toBeVisible();
    const trackingCode = (await dialog.locator("dd").filter({ hasText: /^RS-/ }).innerText()).trim();
    expect(trackingCode).toMatch(/^RS-[A-Z0-9-]+$/);

    const row = queryOne<ReservationRow>(
      "SELECT id, type, car_slug, car_name, price, customer_name, customer_contact, preferred_date, status FROM reservations WHERE id = ?",
      trackingCode,
    );
    expect(row, "reservation should be persisted under the receipt code").toBeTruthy();
    expect(row?.type).toBe("reserve");
    expect(row?.car_slug).toBe("ferrari-488");
    // Name and price come from the inventory row on the server, not the browser.
    expect(row?.car_name).toBe("Ferrari 488 GTB");
    expect(row?.price).toBe(198000);
    expect(row?.customer_name).toBe("E2E Reservation UI");

    const notify = queryOne<{ to_email: string; body_text: string; status: string }>(
      "SELECT to_email, body_text, status FROM email_outbox WHERE kind = 'reservation_notify' AND related_id = ?",
      trackingCode,
    );
    expect(notify?.to_email).toBe(SALES_EMAIL);
    expect(notify?.body_text).toContain("Ferrari 488 GTB");
  });

  test("test-drive flow books the chosen car", async ({ page }) => {
    await page.goto("/cars/bmw-m4");
    await expect(page.getByRole("heading", { level: 1, name: "BMW M4 Competition" })).toBeVisible();

    await page.getByRole("button", { name: "رزرو تست درایو" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "رزرو تست درایو" })).toBeVisible();
    await expect(page.locator("#booking-car")).toHaveValue("bmw-m4");

    await page.waitForTimeout(FORM_FILL_MS);
    await page.locator("#booking-name").fill("E2E Test Drive UI");
    await page.locator("#booking-contact").fill("test.drive@luxe-motors.test");
    await page.locator("#booking-consent").check();
    await page.getByRole("button", { name: /ثبت زمان تست درایو/ }).click();

    await expect(dialog.getByText("درخواست شما ثبت شد.")).toBeVisible();
    const trackingCode = (await dialog.locator("dd").filter({ hasText: /^RS-/ }).innerText()).trim();

    const row = queryOne<ReservationRow>(
      "SELECT id, type, car_slug, car_name, price, customer_name, customer_contact, preferred_date, status FROM reservations WHERE id = ?",
      trackingCode,
    );
    expect(row?.type).toBe("test-drive");
    expect(row?.car_slug).toBe("bmw-m4");
    expect(row?.car_name).toBe("BMW M4 Competition");
    expect(row?.price).toBe(120000);
  });

  test("a forged price and car name in the payload are ignored by the server", async ({ request }) => {
    const forged = await request.post("/api/reservations", {
      data: {
        type: "reserve",
        carSlug: "ferrari-488",
        carName: "Forged 1-dollar car",
        price: 1,
        customerName: "E2E Forged Payload",
        customerContact: "forged.payload@luxe-motors.test",
        preferredDate: "2026-12-30",
        fulfillment: "تحویل VIP در نمایشگاه",
        consent: true,
      },
    });
    expect(forged.status(), await forged.text()).toBe(201);
    const { id } = (await forged.json()) as { id: string };

    const row = queryOne<ReservationRow>(
      "SELECT id, type, car_slug, car_name, price, customer_name, customer_contact, preferred_date, status FROM reservations WHERE id = ?",
      id,
    );
    expect(row?.car_name).toBe("Ferrari 488 GTB");
    expect(row?.price).toBe(198000);
    expect(row?.car_slug).toBe("ferrari-488");

    // A car that is not in the inventory is refused with 422.
    const missing = await request.post("/api/reservations", {
      data: {
        type: "reserve",
        carSlug: "not-in-inventory",
        customerName: "E2E Missing Car",
        customerContact: "missing.car@luxe-motors.test",
        preferredDate: "2026-12-30",
        fulfillment: "تحویل VIP در نمایشگاه",
        consent: true,
      },
    });
    expect(missing.status()).toBe(422);
    const body = (await missing.json()) as { error: { code: string } };
    expect(body.error.code).toBe("car_not_found");
  });
});
