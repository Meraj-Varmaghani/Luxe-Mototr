/**
 * Throwaway admin accounts for the per-run E2E database in the OS temp folder.
 * They never exist in data/luxe.db and the passwords protect nothing real.
 */
export const OWNER = { email: "e2e-owner@luxe-motors.test", password: "E2e-owner-pass-2026!" };
export const AGENT = { email: "e2e-agent@luxe-motors.test", password: "E2e-agent-pass-2026!" };
// Dedicated owner account for the MFA spec, so enabling TOTP never locks out
// the owner used by the rest of the admin suite.
export const MFA_ADMIN = { email: "e2e-mfa@luxe-motors.test", password: "E2e-mfa-pass-2026!" };

export const SMTP_HOST = "127.0.0.1";
export const MAIL_FROM = "Luxe Motors E2E <no-reply@luxe-motors.test>";
export const SALES_EMAIL = "sales@luxe-motors.test";
