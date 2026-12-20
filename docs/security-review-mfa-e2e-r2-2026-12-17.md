# Security review — MFA + Playwright E2E change set — Round 2 re-review

Date: 2026-12-17 · Reviewer: Security (veto) · Mode: read-only (verification only)
Repo: `E:\luxe-motors` · Baseline: `docs/security-review-mfa-e2e-2026-12-16.md`
Commit state: working tree (no `git` CLI on this host, so no commit hash)

## Summary

**Verdict: CLEARED — all 8 prior findings are CLOSED (2 High, 4 Medium, 2 Low). No Critical or High findings remain. One new Low finding (L-3) is non-blocking.**

The round-1 veto items are fixed in code and confirmed at runtime against a fresh production build and throwaway databases on spare ports:

- **H-1 (CLOSED):** login and MFA no longer share a rejecting global bucket. With `TRUST_PROXY_HOPS=0` there is no rejecting auth bucket (per-account lockout is the control); with a trusted proxy, login/MFA each get separate 20/15-min per-IP buckets. 30 junk logins left a legitimate login at `200`; behind `TRUST_PROXY_HOPS=1`, the 21st request from one IP was `429` while a second IP was still `401`.
- **H-2 (CLOSED):** production defaults to `MFA_ENFORCEMENT=required`. Unenrolled owner and agent password logins return `403 mfa_enrollment_required`, set no `luxe_admin`/`luxe_mfa` cookie, and admin APIs stay `401`. `db:preflight` fails on unenrolled admins or placeholder/missing secrets and passed once both accounts were enrolled via the CLI.
- **M-1/M-2/M-3 (CLOSED):** lockout is keyed `user:<id>` across email/phone/TOTP; re-auth has separate `reauth:<purpose>:user:<id>` counters with a TOTP requirement for recovery-code regeneration; confirming enrolment revokes every session and clears the cookie.
- **L-1/L-2/M-4 (CLOSED):** 16-symbol/80-bit recovery codes; temp guard enforces `os.tmpdir()` containment before deletion; CI Actions are SHA-pinned (verified against GitHub tag refs), gitleaks is configured, and both production and full `npm audit` report 0.

New non-blocking observation: **L-3 (Low)** — `tests/e2e/global-teardown.mjs` deletes `E2E_RUN_DIR` without re-validating it through the temp guard (the validated paths are `launch.mjs` and `cleanup-temp.mjs`). Details under Findings.

| # | Severity | Status | Evidence (primary code) |
|---|---|---|---|
| H-1 | High | **CLOSED** | `src/lib/auth-rate-limit.ts:18-56`, `src/lib/http.ts:47-82`, `src/app/api/auth/login/route.ts:42-54`, `src/app/api/auth/mfa/route.ts:25-37`, `README.md:72` |
| H-2 | High | **CLOSED** | `src/lib/mfa-policy.ts:11-23`, `src/app/api/auth/login/route.ts:137-154`, `scripts/preflight.mjs:38-49,55-111` |
| M-1 | Medium | **CLOSED** | `src/lib/login-guard.ts:61-67`, `src/app/api/auth/login/route.ts:84-97`, `src/lib/mfa-service.ts:211-222` |
| M-2 | Medium | **CLOSED** | `src/lib/login-guard.ts:69-74`, `src/app/api/admin/mfa/enroll/route.ts:25-63`, `confirm/route.ts:39-98`, `recovery-codes/route.ts:31-97`, `src/lib/mfa-service.ts:304-338` |
| M-3 | Medium | **CLOSED** | `src/app/api/admin/mfa/confirm/route.ts:100-123`, `src/lib/auth.ts:91-98`, `src/components/admin/mfa-settings.tsx:121-143` |
| M-4 | Medium | **CLOSED** (not executed on GitHub-hosted CI here) | `.github/workflows/ci.yml:18-56,58-93`, `.gitleaks.toml:1-13`, `package.json` (`vitest ^5.1.2`) |
| L-1 | Low | **CLOSED** | `src/lib/mfa.ts:138-148,184-215`, `src/lib/mfa-service.ts:255-273` |
| L-2 | Low | **CLOSED** | `tests/e2e/temp-guard.mjs:21-57`, `tests/e2e/launch.mjs:33-41,66-72`, `tests/e2e/cleanup-temp.mjs:20-32`, `playwright.config.ts:12-19`, `tests/e2e/required-mfa.spec.ts:156-160` |
| L-3 | Low (new) | **Open, non-blocking** | `tests/e2e/global-teardown.mjs:15-24` |

## Files changed

- **Authored:** `docs/security-review-mfa-e2e-r2-2026-12-17.md` (this report only).
- **Not modified:** `src/`, `tests/`, `.github/`, `data/`, `backups/`, `uploads/`, dependency manifests/lockfile, CI config, `.env.example`, docs from the implementation pass.
- **Reviewed (read-only):** `src/lib/auth-rate-limit.ts`, `src/lib/http.ts`, `src/lib/mfa-policy.ts`, `src/lib/mfa-service.ts`, `src/lib/mfa.ts`, `src/lib/login-guard.ts`, `src/lib/secrets.ts`, `src/lib/rate-limit.ts`, `src/lib/auth.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/mfa/route.ts`, `src/app/api/admin/mfa/{enroll,confirm,recovery-codes}/route.ts`, `src/components/admin/mfa-settings.tsx`, `src/lib/store.tsx`, `scripts/preflight.mjs`, `scripts/create-admin.mjs`, `scripts/enroll-mfa.mjs`, `.github/workflows/ci.yml`, `.gitleaks.toml`, `playwright.config.ts`, `tests/e2e/{temp-guard,temp-guard.test,launch,cleanup-temp,global-teardown}.mjs`, `tests/e2e/{accounts,helpers}.ts`, `tests/e2e/{mfa,required-mfa}.spec.ts`, `package.json`, `README.md`, `BACKEND.md`, `DECISIONS.md`, `docs/phase-2-hardening-2026-12-16.md`.
- **Test side effects (all gitignored/temporary):** runtime probes used a temporary production build in `.next-test` and temp databases/keys under `%TEMP%\sec-r2-*`; both were removed after the probes (verified absent). `npm run test:e2e` rebuilt `.next-e2e` and refreshed `playwright-report/`/`test-results/` (pre-existing gitignored paths), and its per-run `luxe-motors-e2e-*` temp folder was cleaned up (verified absent). `npm run typecheck` refreshed gitignored `tsconfig.tsbuildinfo`. `data/luxe.db` (mtime 2026-12-13 23:27), `data/luxe.db-wal` (08:52), `backups/` (latest 2026-12-16) and `uploads/` were not touched; all mtimes predate this review (started 19:31).

## Evidence

### Commands run

| Check | Result |
|---|---|
| `npm test -- --reporter=dot` | **17 files passed, 228 tests passed** (Vitest 5.1.2) |
| `npm run typecheck` | passed (`tsc --noEmit`) |
| `npm run lint` | passed (`eslint`) |
| `npm run test:e2e:guard` | **5/5 guard tests passed** |
| `npm run build` (temporary `NEXT_DIST_DIR=.next-test`, temp DB) | passed |
| `npm run test:e2e` (production build, spare `E2E_PORT=3411`, Chrome fallback) | **18 passed (1.2m)**, including `mfa.spec.ts` (29.4s) and `required-mfa.spec.ts` (3.1s) |
| `npm audit --omit=dev --audit-level=low` | **0 vulnerabilities** |
| `npm audit` (full tree) | **0 vulnerabilities** (Vitest 5.1.2 resolved the prior dev advisories) |
| GitHub API tag refs for the four pinned Actions | all four SHAs match the tagged commits (see M-4) |

### Runtime probes (temporary production build/DBs, `NODE_ENV=production`, random salts/keys, `127.0.0.1`)

**Server A — `MFA_ENFORCEMENT=required`**

1. **H-2 unenrolled gate:** owner and agent with correct passwords both returned `403 {"error":{"code":"mfa_enrollment_required"}}`; no `luxe_admin` or `luxe_mfa` cookie was set; `GET /api/admin/messages` without a session returned `401`.
2. **Preflight:** `NODE_ENV=production` (no explicit override) with 2 unenrolled admins → exit `1`, `admins=2 enrolled=0 unenrolled=2`, masked emails only. With `MFA_ENFORCEMENT=optional` → exit `0` with an explicit override warning. With `IP_HASH_SALT=change-me-to-a-long-random-string` → exit `1`. After CLI enrolment of owner and agent → exit `0` (`admins=2 enrolled=2 unenrolled=0`), and the database file SHA-256 was identical before/after (read-only confirmed). Removing `MFA_ENCRYPTION_KEY` → exit `1` (`MFA_ENCRYPTION_KEY is missing, a placeholder, or not a 32-byte key`).
3. **Enrolled login:** owner password step → `200 {"ok":true,"mfaRequired":true,"expiresInSeconds":300}`, `luxe_mfa` set, no `luxe_admin`. Wrong code → `401`. Valid TOTP → `200`, `luxe_admin` set, `GET /api/admin/messages` → `200`. Agent password step also `200 mfaRequired`. A CLI-issued recovery code completed login (`200`); reusing the same code on a fresh challenge returned `401 invalid_code`.
4. **L-1 format:** CLI printed 10 recovery codes, every one matching `XXXX-XXXX-XXXX-XXXX` (16 symbols after removing hyphens, 4 groups).

**Server B — `MFA_ENFORCEMENT=optional`, `TRUST_PROXY_HOPS=0`**

5. **M-1 dual identifier:** owner with email + phone, MFA enrolled. Eight wrong TOTP codes → `[401,401,401,401,401,401,401,401]`. Email + correct password then → `429 account_locked`; **phone + correct password → `429 account_locked`**. `login_failures` held exactly one row, `user:<uuid>` with `failures=8`, locked; no `identifier:*` row.
6. **M-3 session revocation:** owner pre-enrolment session `GET /api/admin/mfa` → `200`; `POST /api/admin/mfa/enroll` → `200`; `POST /api/admin/mfa/confirm` → `200` with 10 recovery codes and a clearing `Set-Cookie: luxe_admin=; Max-Age=0`. The **same old cookie then returned `401`**, and `admin_sessions` rows for that user = `0`.
7. **M-2 recovery-code step-up:** after a fresh recovery-code login, `POST /api/admin/mfa/recovery-codes` with wrong TOTP → `422 invalid_code`; with correct password + current TOTP → `200` and 10 new codes. After regeneration the old code returned `401` and a new code returned `200`.
8. **M-2 re-auth lockout:** owner session; 8 wrong-password `enroll` attempts with rotating `X-Forwarded-For` → `[403×7, 429]`; a 9th attempt with the **correct** password and a new IP → `429 account_locked`. Wrong password on `confirm` → `403 invalid_password`; on `recovery-codes` → `403 invalid_password` (separate purposes). Normal password login immediately afterward → `200`. Lock rows: `reauth:enroll:user:<id>` failures 8, `reauth:confirm:user:<id>` failures 1, `reauth:recovery:user:<id>` failures 1; no `user:<id>` login-lock row.
9. **H-1 with `TRUST_PROXY_HOPS=0`:** 30 junk logins from rotating `X-Forwarded-For` values → 30× `401`, **0× `429`**; a legitimate login right after → `200`. `rate_limits` held `auth:login:untrusted` (count 39) and `auth:mfa:untrusted` (count 11); no `auth:login:ip:*` rows.

**Server C — `TRUST_PROXY_HOPS=1`**

10. **H-1 trusted proxy:** 21 junk logins from IP A (`203.0.113.10`) → first 20 × `401`, **21st `429 rate_limited`**. IP B (`203.0.113.11`) → `401 invalid_credentials` (independent bucket). Forged chain `198.51.100.77, 203.0.113.10` → `429 rate_limited` (last hop used; left entry cannot mint a fresh bucket). `POST /api/auth/mfa` from the exhausted IP A → `401 mfa_expired`, **not** `429` (login and MFA purposes have separate buckets).

### Prior findings — verification detail

- **H-1 — CLOSED.** `authRateLimit()` (`src/lib/auth-rate-limit.ts:36-56`) uses `auth:${purpose}:ip:${hashIp(ip)}` with `limit=20`, `windowMs=15 min` (`:18-31`) only when `getTrustedClientIp` returns an address, and returns `{ok:true}` unconditionally when the address is unknown (`:40-52`), incrementing a non-rejecting 600/15-min `auth:<purpose>:untrusted` counter and logging at most once per hour (`:33-34,46-51`). `getTrustedClientIp` returns `null` for `TRUST_PROXY_HOPS=0` and otherwise takes the Nth entry from the right (`src/lib/http.ts:47-78`). Both routes perform `isSameOrigin` **before** the limiter (`login/route.ts:42-46`, `mfa/route.ts:25-29`). RFC/proxy caveat and actual limits are now documented (`README.md:72`, `.env.example:45-54`, `BACKEND.md:164-165,330`). The old shared `login:<hash>`/`mfa-manage` keys are gone (grep found no remaining call sites).
- **H-2 — CLOSED.** `resolveMfaEnforcement` defaults to `required` when `NODE_ENV=production` and rejects unrecognised values to the env default (`src/lib/mfa-policy.ts:11-23`). `POST /api/auth/login` checks `resolveMfaEnforcement() === "required"` before creating a session, clears failures, writes `auth.mfa_enrollment_required` (no secrets), returns `403 mfa_enrollment_required`, sets no cookie and does not touch `last_login_at` (`src/app/api/auth/login/route.ts:137-154`). `scripts/preflight.mjs` is read-only (verified by DB hash), checks all three secrets when production or required (`:38-49`), checks the `admin_users` table/column and lists unenrolled accounts with masked emails (`:55-101`), exits 1 on any issue (`:108-111`), and explicitly prints the override warning if production runs `optional` (`:117-120`). Docs updated (`README.md:46-60,74`, `BACKEND.md:128-140,331`). Residual notes under Open risks (explicit optional override; pre-existing sessions while toggling from optional).
- **M-1 — CLOSED.** `accountLockKey(userId)` = `user:<id>`; `identifierLockKey` is used only when the account row was not found (`src/app/api/auth/login/route.ts:84-97`). `startChallenge` stores `accountLockKey(user.id)` (`mfa-service.ts:182`) and `verifyMfaChallenge` derives the lock key from `challenge.user_id`, not the submitted identifier (`mfa-service.ts:211-222,275-285`). Runtime probe confirmed email and phone share one counter (pending step 5); unit tests cover the same (`tests` in `mfa-flow.test.ts:563-622`).
- **M-2 — CLOSED.** `reauthLockKey(userId, purpose)` produces `reauth:enroll|confirm|recovery:user:<id>` (`login-guard.ts:69-74`). All three routes check the lock before parsing/verifying, record failures on wrong password and return `429 account_locked` once locked (`enroll/route.ts:25-63`, `confirm/route.ts:39-68,93-98`, `recovery-codes/route.ts:31-60,81-97`). Recovery regeneration additionally requires `{password, code}` and calls `verifyMfaCodeForUser`, which verifies a current TOTP against the stored secret and atomically spends the time step (`recovery-codes/route.ts:66-97`, `mfa-service.ts:304-338`); wrong TOTP counts toward the same `reauth:recovery` lock. Validation schema requires the code field for recovery regeneration. Runtime probes steps 7-8 and `mfa-flow.test.ts:624-761` confirm per-purpose locks, IP independence, and that normal login is unaffected.
- **M-3 — CLOSED.** On successful confirm, `revokeUserSessions(user.id)` (no `exceptToken`) deletes every session for the user and the response clears `luxe_admin` with `maxAge: 0` (`confirm/route.ts:100-123`, `auth.ts:91-98`). UI stores the codes, requires clicking «ذخیره کردم؛ ورود مجدد», calls `logout()` and `router.replace("/login")` (`mfa-settings.tsx:121-143,184-213`). Runtime probe step 6 plus `tests/e2e/mfa.spec.ts` (passing) confirm the old cookie is `401` and `mfa.spec` also covers the UI flow.
- **M-4 — CLOSED.** CI pins:
  - `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1) — GitHub API tag ref matches this SHA;
  - `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (v7.2.0) — matches;
  - `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9` (v7.0.2) — matches;
  - `gitleaks/gitleaks-action@e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e` (v3.0.0) — matches.
  `verify` keeps `permissions: contents: read`, runs gitleaks with the checked-in `.gitleaks.toml` and full git history (`fetch-depth: 0`), runs the temp-guard test, typecheck, lint, tests, build, and production audit (`ci.yml:1-56`). The separate E2E job installs Chromium and runs Playwright (`:58-93`). `.gitleaks.toml` extends default rules and allowlists only the public RFC 6238 test-vector secret and the throwaway unit-test password (`:1-13`). Vitest is `^5.1.2` and the full audit is clean. Notes: the workflow was not executed on GitHub-hosted CI in this review, and `GITLEAKS_LICENSE` is required for organization-owned repos (the workflow passes the secret).
- **L-1 — CLOSED.** `RECOVERY_CODE_LENGTH=16` over the 32-symbol alphabet = 80 bits; MFA panel and CLI both generate from 16 symbols via `generateRecoveryCodes()` (`mfa.ts:184-210`), grouped `XXXX-XXXX-XXXX-XXXX`. Verifier canonicalises and accepts normalized lengths 8-32, preserving legacy 10-symbol codes until used/regenerated (`mfa-service.ts:255-273`); unit coverage at `mfa-flow.test.ts:990+`. Runtime probes confirmed format, single-use, and old codes failing after regeneration (steps 4, 6-7, and A). Hashing remains Argon2id and regeneration still deletes all old hashes (`mfa-service.ts:146-166`).
- **L-2 — CLOSED.** `resolveSafeTempRoot` resolves `E2E_DB_PATH`'s parent, requires basename prefix `luxe-motors-e2e`, requires strict containment inside resolved `os.tmpdir()` via `path.relative` (non-empty, not `..`, not absolute), realpath-checks an existing directory, and rejects paths inside the repo (`tests/e2e/temp-guard.mjs:21-57`). `launch.mjs` validates before `fs.rmSync(tempRoot)` (`:33-41,66-72`); `cleanup-temp.mjs` validates before deleting (`:20-32`); `required-mfa.spec.ts` validates its own temp DB (`:156-160`); `playwright.config.ts` creates a unique `mkdtempSync` directory per run (`:12-19`). `npm run test:e2e:guard` passes 5/5; the full E2E suite passes. Residual gap tracked as L-3 below.

### New finding

- **L-3 (Low, non-blocking) — `global-teardown.mjs` deletes `E2E_RUN_DIR` without the guard.** `tests/e2e/global-teardown.mjs:15-24` reads `process.env.E2E_RUN_DIR` and calls `fs.rmSync(runDir, {recursive:true, force:true})` directly, only passing the path through `resolveSafeTempRoot` indirectly in the detached `cleanup-temp.mjs` retry. In the normal flow `playwright.config.ts:12-18` sets `E2E_RUN_DIR` to a `mkdtemp` directory only when it creates the DB itself. However, if a caller supplies `E2E_DB_PATH` (so the config does not overwrite `E2E_RUN_DIR`) and the environment already contains an `E2E_RUN_DIR`, teardown would recursively delete that arbitrary path. This requires control of the test process environment, hence Low. Suggested fix: validate `runDir` with `resolveSafeTempRoot(path.join(runDir, "e2e.db"), { repoRoot: process.cwd() })` before the sync delete, and/or clear `E2E_RUN_DIR` in `playwright.config.ts` whenever `E2E_DB_PATH` is supplied externally.

### Still sound (re-checked, no regression)

- TOTP RFC 6238 (HMAC-SHA1, 6 digits, 30 s, ±1), atomic `totp_last_used_step` replay blocking; AES-256-GCM secret encryption with random IV/tag, fail-closed production key, placeholder rejection; single-use hashed challenges, 5-min TTL, atomic consumption, HttpOnly/SameSite/Secure cookie handling; hashed single-use recovery codes; owner-only + same-origin + `no-store` MFA routes; audit entries without codes/secrets; additive `ensureColumns`/`CREATE TABLE IF NOT EXISTS` migration; CLI enrolment validates key and code before writing and revokes sessions; daily cleanup of expired challenges; security headers include `no-store` on `/api/*` and `/admin`; E2E accounts are throwaway `.test` addresses with random per-run secrets and a local SMTP sink.

## Open risks

1. **`TRUST_PROXY_HOPS=0` intentionally has no rejecting auth rate limit.** Availability is protected (no global lockout), but the app relies on per-account lockout and does not cap total login/MFA request volume; an unauthenticated flood still costs SQLite writes and Argon2 verifications. Deploy behind a proxy that appends/overwrites `X-Forwarded-For` with `TRUST_PROXY_HOPS=1` (or add edge rate limiting). Conversely, setting `TRUST_PROXY_HOPS>0` without such a proxy lets clients rotate buckets (documented in `README.md:72`).
2. **Explicit `MFA_ENFORCEMENT=optional` in production is an override.** `db:preflight` exits `0` with a warning in that configuration (`scripts/preflight.mjs:117-120`). Treat any production `optional` as a release blocker in the deploy checklist; do not rely on preflight exit code alone if the env is operator-controlled.
3. **Sessions issued while optional for unenrolled accounts are not re-checked by the enforcement gate.** The login gate only blocks new password-only sessions; `getSessionUser` does not consult `MFA_ENFORCEMENT`. CLI/panel enrolment revokes sessions for that account, so a normal required-mode rollout via CLI is covered, but flipping `optional` → `required` without enrolling/deleting `admin_sessions` would leave existing 12-hour sessions valid. Clear `admin_sessions` or enrol all accounts when switching modes.
4. **Per-account lockout remains a targeted denial-of-service knob.** Anyone who knows an admin's email can spend 8 wrong passwords to lock that single account for 15 minutes. This is inherent to the chosen lockout design and no longer global; monitor `auth.login_failed`/`locked` audit rows.
5. **Key-loss and operational lockout** remain as before: losing `MFA_ENCRYPTION_KEY` makes enrolled accounts fail closed (`mfa_unavailable`) until re-enrolment with `--reset`; there is no self-service disable route. Back up the key separately and document recovery.
6. **CI operational notes for M-4:** gitleaks was reviewed/configured but not executed on GitHub-hosted CI in this review; the action needs `GITLEAKS_LICENSE` for organization repos; the allowlist is repository-wide (two exact known test fixtures) rather than path-scoped to tests — consider scoping paths if stricter matching is required.
7. **L-3 (Low):** `global-teardown.mjs` path validation gap described above; fix in a follow-up, does not block merge.
8. **Pre-existing items not re-reviewed here:** production CSP nonce (`script-src 'unsafe-inline'`), legal review of privacy/terms, and the other phase-2 "Still open" items remain tracked outside this MFA/E2E review and are not waived by this clearance.
