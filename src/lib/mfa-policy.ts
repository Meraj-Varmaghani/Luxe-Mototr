/**
 * Server-side MFA enforcement policy.
 *
 * `required` means an admin without a confirmed TOTP enrolment can never get a
 * session from the password step. Production defaults to `required`; local
 * development and the test suite default to `optional` so an operator can
 * bootstrap the first account.
 */
export type MfaEnforcement = "required" | "optional";

export function resolveMfaEnforcement(
  env: Record<string, string | undefined> = process.env,
): MfaEnforcement {
  const raw = env.MFA_ENFORCEMENT?.trim().toLowerCase();
  if (raw === "required") return "required";
  if (raw === "optional") return "optional";
  if (raw) {
    console.error(
      `[security] MFA_ENFORCEMENT="${env.MFA_ENFORCEMENT}" is not "required" or "optional"; using the environment default.`,
    );
  }
  return env.NODE_ENV === "production" ? "required" : "optional";
}
