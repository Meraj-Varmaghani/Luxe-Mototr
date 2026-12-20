import type { AdminUser } from "./auth";
import { getDb } from "./db";
import { getClientIp, hashIp, sanitizeForLog } from "./http";

export type AuditInput = {
  actor: AdminUser | null;
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: string;
  request?: Request;
};

/**
 * Append-only record of who touched personal data or the inventory, and from
 * where. Best effort: a logging failure must never break the request it
 * describes, but it is surfaced on the server console.
 */
export function recordAudit(input: AuditInput): void {
  try {
    let ipHash = "";
    if (input.request) {
      try {
        ipHash = hashIp(getClientIp(input.request));
      } catch {
        // No salt in production: keep the entry, without an address hash.
      }
    }
    getDb()
      .prepare(
        `INSERT INTO audit_log
           (actor_id, actor_email, actor_role, action, target_type, target_id, detail, ip_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.actor?.id ?? "",
        input.actor?.email ?? "",
        input.actor?.role ?? "",
        input.action,
        input.targetType ?? "",
        sanitizeForLog(input.targetId ?? ""),
        sanitizeForLog(input.detail ?? ""),
        ipHash,
        new Date().toISOString(),
      );
  } catch (error) {
    console.error(`[audit] write failed: ${sanitizeForLog(String(error))}`);
  }
}
