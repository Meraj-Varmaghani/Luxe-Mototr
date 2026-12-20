import { expect, type APIRequestContext } from "@playwright/test";

export const SEED_PREFIX = "E2E-Seed";

/** Creates a contact message through the public API so admin lists have real rows. */
export async function seedMessageThroughApi(
  request: APIRequestContext,
  index: number,
): Promise<{ id: string; name: string }> {
  const name = `${SEED_PREFIX}-${String(index).padStart(2, "0")}`;
  const response = await request.post("/api/contact", {
    data: {
      name,
      email: `e2e.seed.${index}@luxe-motors.test`,
      phone: "",
      subject: `Seed ${index}`,
      message: `Seed message ${index} created for the admin list checks.`,
      consent: true,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const body = (await response.json()) as { id: string; status: string };
  return { id: body.id, name };
}
