# Phase 2 hardening — 2026-12-16

Follow-up to `docs/security-review-phase1-2026-12-16.md`. Everything below was
implemented in `src/` and verified with `npm run typecheck`, `npm run lint`,
`npm test` (188 tests), `npm run build`, and a production smoke run on a
temporary database and port (not the live `data/luxe.db`).

## Closed

| ID | Fix | Where |
|---|---|---|
| H-1 (auth rework) | Security review finding H-1: login and MFA no longer share a rejecting global bucket. `AUTH_RATE_LIMITS` is the single source: `login` and `mfa` are each 20 requests/15 min per hashed trusted-proxy client address. With `TRUST_PROXY_HOPS=0` the address is unknown (`getTrustedClientIp` → `null`), so the auth limiter rejects nothing: per-account lockout (8 failures/15 min) is the control, and a 600/15 min non-rejecting counter only logs a throttled warning. Public form endpoints keep their separate 60/h shared `"unknown"` cap. README claim corrected. | `lib/auth-rate-limit.ts`, `lib/http.ts`, `api/auth/login`, `api/auth/mfa`, `README.md`, `BACKEND.md`, `.env.example` |
| H-1 (public forms) | A forged `X-Forwarded-For` can no longer rotate the bucket (`TRUST_PROXY_HOPS=0` ignores the header). Public form buckets are wider (60/h when address is unknown). The honeypot/time-trap runs **before** the limiter, so a bot or a cross-site form cannot spend a real visitor's quota. Public POSTs reject cross-site requests via `Sec-Fetch-Site`/`Origin`. | `lib/http.ts`, `lib/auth.ts`, `api/contact`, `api/reservations`, `api/newsletter` |
| H-2 | Published sample salt is rejected exactly like a missing one (`isPlaceholderSalt`: <16 chars or a known sample). `.env.example` now ships the salt commented out. Production without a real salt fails closed. | `lib/http.ts`, `.env.example` |
| H-4 | `agent` sessions are read-only: delete/export/inventory changes/restore/image upload require `owner` (server-side 403 + UI banner and guards). Append-only `audit_log` records login success/failure, full message view, message/reservation delete, car create/update/delete/restore/image upload, and every CSV export with actor, role, target and IP hash. | `lib/audit.ts`, `lib/auth.ts`, all `api/admin/*`, `components/admin/admin-dashboard.tsx` |
| M-1 | JSON bodies are capped while streaming; a missing/lying `Content-Length` cannot pass the limit. Login caps at 4 KB. | `lib/api-request.ts` |
| M-2 | Privacy text matches the code: newsletter stores only the address, deletion leaves an anonymous tombstone, and the audit trail is disclosed. | `app/privacy/page.tsx` |
| M-3 | Newsletter is a real double opt-in: `newsletter_subscribers` table, 48-hour single-use token, confirmation and unsubscribe pages, unsubscribe link in every mail, no mail at all without SMTP (503 instead of a fake success). Export type `newsletter` for the owner. | `api/newsletter/*`, `lib/mailer.ts`, `components/layout/newsletter-form.tsx` |
| M-4 | Consent now stores `consent_version` (policy 1.2, 2026-12-16) on messages and reservations; privacy and terms pages read their version/date from one module. | `lib/policy.ts`, `lib/db.ts`, `api/contact`, `api/reservations`, legal pages |
| M-5 | `limit`/`offset` are parsed as bounded integers; `1.5`, `1e308` and negatives can no longer produce a 500. | `lib/http.ts` (`parseIntegerParam`) |
| M-6 | CSV cells strip CR/LF and all control bytes (including NUL) before the formula check, on the server and in the client writer. Export is owner-only and audited. | `lib/csv-server.ts`, `lib/csv.ts`, `api/admin/export` |
| M-7 / G17 | No invented business identity: phone, email, address, hours and social links come from `NEXT_PUBLIC_*` env vars and are omitted from the footer and JSON-LD when unset. Terms now say toman, and the invented $1,000 deposit/48-hour hold was replaced with "announced in writing before payment". | `lib/site.ts`, `components/layout/footer.tsx`, `app/layout.tsx`, `app/terms/page.tsx` |
| M-8 (partial) | JSON-LD escapes `<` before embedding. CSP still allows `unsafe-inline` for scripts. | `app/layout.tsx` |
| M-9 | CI runs `npm audit --omit=dev --audit-level=high`; dev-toolchain advisories remain tracked separately. | `.github/workflows/ci.yml` |
| M-10 | Rate-limit keys are salted (`RATE_LIMIT_SALT`, falling back to `IP_HASH_SALT`); the counter table no longer holds a plain unsalted digest of an email or phone. | `lib/rate-limit.ts` |
| L-1 | Persian/Arabic digits are accepted by the client forms too (one shared rule for browser and server); the placeholder `۰۹۱۲…` now validates. | `lib/phone.ts`, `lib/validation.ts`, contact and booking forms |
| — (retention) | The daily cleanup now also purges `audit_log` older than the retention window (365 days), `login_failures` older than 7 days, and never-confirmed newsletter sign-ups whose link expired more than 30 days ago. Script and in-app job keep the same rules; privacy text states the periods. | `lib/maintenance.ts`, `scripts/db-maintenance.mjs`, `app/privacy/page.tsx` |
| H-3 | Originally delivered in-house and **reworked after `docs/security-review-mfa-e2e-2026-12-16.md`** (H-1, H-2, M-1, M-2, M-3, L-1). TOTP two-step login with enrolment and recovery codes. `POST /api/auth/login` keeps the password step but, for accounts with MFA, only issues a 5-minute single-use challenge (opaque `luxe_mfa` cookie; DB stores its SHA-256, bound to the resolved account and its lockout key) and creates no session until `POST /api/auth/mfa` verifies a 6-digit TOTP code (HMAC-SHA1, 30 s step, ±1 window, replay blocked by `totp_last_used_step`) or an unused recovery code. The secret is stored only as AES-256-GCM ciphertext under `MFA_ENCRYPTION_KEY` (fail-closed in production); 10 `XXXX-XXXX-XXXX-XXXX` (16-symbol, 80-bit) recovery codes are Argon2id-hashed and single-use; legacy 10-symbol codes still verify until used or regenerated. Account lockout (8 failures/15 min) is keyed by resolved account `user:<id>`, so email and phone share one second-factor allowance; hashed `identifier:<hash>` only for unknown accounts. **H-2 enforcement:** `MFA_ENFORCEMENT=required|optional`, default `required` in production and `optional` in dev/test; in `required`, a password-only login for `mfa_enabled=0` returns `403 mfa_enrollment_required` (Persian message), sets no `luxe_admin`/`luxe_mfa` cookie, creates no session and does not touch `last_login_at`; audit `auth.mfa_enrollment_required`. `npm run db:preflight` is the pre-start/deploy gate: non-zero when required mode has any unenrolled admin or when `MFA_ENCRYPTION_KEY`/`IP_HASH_SALT`/`RATE_LIMIT_SALT` is missing/placeholder; read-only, masked email list, safe to run on a live DB. **M-2:** `/api/admin/mfa/{enroll,confirm,recovery-codes}` each have a per-owner lockout `reauth:<purpose>:user:<id>` (8 failures/15 min → `429 account_locked`, independent of IP, not shared between routes or with normal login); recovery-code regeneration additionally requires `{password, code}` with a current TOTP code spent atomically (`verifyMfaCodeForUser`). **M-3:** successful confirm revokes all sessions of the account including the current one, clears `luxe_admin`, and the owner UI shows the codes then sends the browser to `/login` ("ذخیره کردم؛ ورود مجدد") for a fresh two-step login; a pre-enrolment cookie gets `401`. **L-1:** recovery codes are 16 symbols / 80 bits. Enrolment: `npm run db:mfa` (prints otpauth URI + secret, confirms first code, revokes sessions, supports `--reset`) and owner-only panel routes re-authenticated with the current password; agents use the CLI only. `/login` has a Persian RTL second step with a recovery-code alternative; the dashboard has an owner-only MFA card. Additive idempotent schema; the daily cleanup also removes expired/used challenges. **Verified:** `npm run typecheck`, `npm run lint`, `npm test` (17 files, 228 tests), `npm run build`, and `db:preflight`/CLI runs against throwaway DBs (live `data/` untouched). | `lib/mfa.ts`, `lib/mfa-service.ts`, `lib/mfa-policy.ts`, `lib/secrets.ts`, `lib/auth-rate-limit.ts`, `lib/login-guard.ts`, `lib/http.ts`, `lib/rate-limit.ts`, `lib/db.ts`, `lib/validation.ts`, `lib/auth.ts` (`revokeUserSessions`), `lib/maintenance.ts`, `api/auth/login`, `api/auth/mfa`, `api/admin/mfa/*`, `scripts/enroll-mfa.mjs`, `scripts/preflight.mjs`, `scripts/db-maintenance.mjs`, `components/auth/login-form.tsx`, `components/admin/mfa-settings.tsx`, `components/admin/admin-dashboard.tsx`, `lib/store.tsx`, `.env.example`, `package.json`, `src/lib/__tests__/mfa*.test.ts` |

## Still open

1. **M-8 CSP nonce** — production CSP still needs `unsafe-inline` for scripts.
2. **L-6 image dimensions** — uploads are capped by bytes and re-encoded, not by
   decoded pixel dimensions (decompression-bomb guard pending).
3. **Legal review** — terms, deposit wording and the privacy text still need a
   lawyer's read before launch.
4. **Admin UI for subscribers** — the export exists; the dashboard has no
   newsletter list yet.
5. **MFA operations after the rework** — The additive migration still leaves
   existing accounts at `mfa_enabled=0`; production now defaults to
   `MFA_ENFORCEMENT=required`, so such accounts cannot obtain a session and
   `node db:preflight` fails until each owner/agent is enrolled with
   `npm run db:mfa` (agents have no panel enrolment path). Operators must set
   real `MFA_ENCRYPTION_KEY`, `IP_HASH_SALT` and `RATE_LIMIT_SALT` and keep a
   backup of them: losing the encryption key makes `mfa_enabled` accounts fail
   closed until `--reset` re-enrolment. There is no self-service "disable MFA"
   route. `MFA_ENFORCEMENT=optional` is only a documented development/test
   override and should not be used in production.
6. **Review items outside this rework** — Security's M-4 (SHA-pinned Actions,
   secret scanning, dev-toolchain advisories) and L-2 (E2E `tempRoot` check
   against `os.tmpdir()`) were not edited in this pass because `tests/e2e` and
   `.github` were out of scope; QA/DevOps track them separately.

_Update 2026-12-16 (rework): H-3 rework verified against `docs/security-review-mfa-e2e-2026-12-16.md` — H-1/H-2/M-1/M-2/M-3/L-1 closed in code; `npm run typecheck`, `npm run lint`, `npm test` (17 files, 228 tests), `npm run build`, and `npm run db:preflight` on throwaway production DBs (pass, unenrolled-fail, placeholder-fail, optional override). QA E2E must set `MFA_ENFORCEMENT=optional` (or pre-enrol seeded admins) and `RATE_LIMIT_SALT` because the harness runs `NODE_ENV=production` with password-only seeded accounts._
