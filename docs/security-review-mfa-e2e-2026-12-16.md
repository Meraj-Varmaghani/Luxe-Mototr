# Security review — MFA + Playwright E2E change set

Date: 2026-12-16 · Reviewer: Security (veto) · Mode: read-only
Repo: `E:\luxe-motors` · Commit state: working tree (no `git` CLI on this host, so no commit hash)

## Summary

**Verdict: BLOCKED — 2 High findings (H-1, H-2), 4 Medium (M-1 to M-4), 2 Low (L-1, L-2). No Critical findings.**

The core MFA design is sound: TOTP verification and replay blocking, AES-256-GCM secret storage with a fail-closed production key, single-use hashed challenge tokens, hashed single-use recovery codes, owner-only/CSRF-protected management routes, non-sensitive audit entries, and an additive migration all hold up. The E2E harness isolates itself to a per-run temp database and throwaway accounts; I found no real data or real secret leakage into the tests or CI artifacts.

The merge is blocked by two High issues:

- **H-1:** the login and MFA steps still collapse into **one global 10-per-15-minute bucket** by default (`TRUST_PROXY_HOPS=0`). Any unauthenticated caller can spend it with ten requests and lock every admin out of the panel for 15 minutes. This is the prior H-1 issue, still open for authentication; the "60/h shared bucket" documented in `README.md:62` is not what `login`/`mfa` implement.
- **H-2:** MFA remains **opt-in** for every existing/unenrolled admin. A password alone still returns a full admin session and API access. The prior H-3 requirement and the standing brief call for MFA on ADMIN/SALES accounts; additive schema safety does not remove that production risk.

Both High findings must be fixed and re-verified before merge/launch. Medium findings should be fixed in the same pass because they affect lockout, session rotation and step-up authentication.

## Files changed

- **Authored:** `docs/security-review-mfa-e2e-2026-12-16.md` (this report only).
- **Not modified:** `src/`, `tests/`, `data/`, `backups/`, `uploads/`, CI config or package manifests.
- **Test side effects:** runtime probes used throwaway directories under the OS temp folder and were removed after the probes (the final cleanup was best-effort). `npm run typecheck` refreshed the existing gitignored build cache `tsconfig.tsbuildinfo`. `npm test` passed and wrote only to its usual temporary test databases.

## Evidence

### Functional checks run in this review

| Check | Result |
|---|---|
| `npm test -- --reporter=dot` | **16 files passed, 212 tests passed** |
| `npm run typecheck` | passed (`tsc --noEmit`) |
| `npm audit --omit=dev --audit-level=low` | **0 vulnerabilities** in production dependencies |
| `npm audit` (full tree) | **2 critical, 1 moderate** — dev-only toolchain (`vitest`, `tinypool`, `@vitest/mocker`) |
| Runtime probes against a **temporary production build/database** (`NODE_ENV=production`, `TRUST_PROXY_HOPS=0`, random salts/key, `.next-e2e`) | Results quoted under each finding; `data/luxe.db` untouched |
| Playwright E2E suite | **Not run in this review** (it rebuilds `.next-e2e` and writes `playwright-report/`/`test-results/`). The checked-in tests and CI wiring were reviewed statically. |

### Runtime probe outputs (condensed)

1. **Plain owner / MFA opt-in (H-2):** seeded owner with `mfa_enabled=0`; `POST /api/auth/login` returned `200 {"ok":true,...,"role":"owner"}`, set a `luxe_admin` session cookie, no `luxe_mfa` cookie, and `GET /api/admin/messages` with that cookie returned `200`.
2. **Global login bucket (H-1):** with `TRUST_PROXY_HOPS=0` and valid random `IP_HASH_SALT`, ten login requests using ten different `X-Forwarded-For` values produced eight `401 invalid_credentials`, then `429 account_locked`, and the **11th request with the correct password returned `429 rate_limited`** (not a login session).
3. **Dual-identifier lockout split (M-1):** after one password step for an MFA account with both email and phone, eight wrong TOTP codes on the email challenge locked the email key (`email login after lockout: 429 account_locked`). Logging in with **the same account's phone + correct password still returned `200 {"mfaRequired":true}`**, issued a fresh challenge, and a wrong code on it returned `401 invalid_code` (not `429`).
4. **MFA-management re-auth (M-2):** with an owner session, 10 wrong current-password attempts on `POST /api/admin/mfa/enroll` using ten different `X-Forwarded-For` values returned `403 invalid_password`; the 11th returned `429 rate_limited`. A normal password login immediately afterwards still returned `200` — the failures were not recorded in the account lockout.
5. **Session rotation after enrolment (M-3):** `GET /api/admin/mfa` before enrolment = `200`; `POST /api/admin/mfa/enroll` = `200` (secret issued); `POST /api/admin/mfa/confirm` = `200` (10 recovery codes). Calling `GET /api/admin/mfa` with the **same pre-enrolment cookie after confirmation** still returned `200 {"enabled":true,...,"recoveryCodesRemaining":10}`.

## Findings

Severity: Critical / High / Medium / Low. Veto = blocks merge under DECISIONS rule 6.

| # | Sev | Veto | Title | Location |
|---|---|---|---|---|
| H-1 | High | **Yes** | Login and MFA share one global 10/15-minute bucket; unauthenticated admin lockout DoS | `src/lib/http.ts:57-85`, `src/app/api/auth/login/route.ts:38-44`, `src/app/api/auth/mfa/route.ts:29-38`, `.env.example:36-41`, `README.md:62` |
| H-2 | High | **Yes** | MFA is opt-in; unenrolled owner/agent still gets a full session with password alone, and agents have no panel enrolment path | `src/lib/db.ts:201-206`, `src/app/api/auth/login/route.ts:99-144`, `README.md:51`, `DECISIONS.md:21` |
| M-1 | Medium | No | Account lockout is keyed by submitted email/phone, so one account has two independent second-factor lockout buckets | `src/app/api/auth/login/route.ts:56-65`, `src/lib/mfa-service.ts:168-185`, `212-220`, `273-282` |
| M-2 | Medium | No | Current-password re-auth for MFA management bypasses the account lockout and shares one global `mfa-manage` bucket | `src/app/api/admin/mfa/enroll/route.ts:23-53`, `confirm/route.ts:30-60`, `recovery-codes/route.ts:22-52` |
| M-3 | Medium | No | Enabling MFA keeps the existing session token valid; stolen pre-enrolment session survives MFA activation | `src/app/api/admin/mfa/confirm/route.ts:88-100`, `src/lib/auth.ts:90-98` |
| M-4 | Medium | No | CI hardening only partial: actions pinned by tag, no secret scan, dev-toolchain criticals not gated | `.github/workflows/ci.yml:19,22,30-31,54,57,73` |
| L-1 | Low | No | Recovery codes have 50 bits of entropy | `src/lib/mfa.ts:17`, `184-193` |
| L-2 | Low | No | E2E temp-directory safety check does not actually verify the path is under `os.tmpdir()` | `tests/e2e/launch.mjs:28-44`, `74` |

---

### H-1 — One global login/MFA bucket locks every admin out for 15 minutes

```ts
// src/lib/http.ts:76-84
export function getClientIp(request: Request): string {
  const hops = trustProxyHops();
  if (hops === 0) return UNKNOWN_CLIENT;          // default: "unknown"
  ...
}
// src/app/api/auth/login/route.ts:38-44
const ip = getClientIp(request);
const limit = rateLimit(`login:${hashIp(ip)}`, 10, 15 * 60 * 1000);
if (!limit.ok) return jsonError(429, "rate_limited", ...);
```

`TRUST_PROXY_HOPS` defaults to `0` (`http.ts:57-63`, `.env.example:41`), so every caller is `"unknown"`. Both `POST /api/auth/login` and `POST /api/auth/mfa` use the **same key** (`login:<hash("unknown")>`) and the same `10 / 15 min` limit. The limiter runs **before** body parsing and credential verification, and `isSameOrigin` passes any non-browser request without `Origin`/`Sec-Fetch-Site`.

**Exploit scenario:** an unauthenticated attacker sends 10 junk `POST /api/auth/login` requests every 15 minutes from anywhere. Every legitimate owner/agent login then gets `429 rate_limited` before their credentials are checked, so the dealership cannot access the panel. A user who already received an MFA challenge is also blocked from completing `/api/auth/mfa`, and the attacker's failed logins count toward the shared bucket. The per-account lockout (`login-guard.ts:4-5`) does not help availability because this global limiter rejects first. With `TRUST_PROXY_HOPS` set to `1+` without a reverse proxy that overwrites/append-sanitises `X-Forwarded-For`, the old prior-review problem returns: a client can rotate the header to mint fresh buckets.

The docs overstate the fix: `README.md:62` says the shared bucket is "60 per hour" (`doc/phase-2...:12` repeats "60/h"), but `login` and `mfa` are `10 / 15 min` and share a key. Contact/reservation/newsletter have separate keys and 60/h caps; auth does not.

**Fix:**
1. Separate the auth limiter keys by purpose and identity: per-IP `login:ip:…`, per-IP `mfa:ip:…`, and per-user `mfa-manage:user:…` (see M-2). Do not share one bucket between the password step, second step and management step.
2. Do not use a rejecting global bucket for authentication. Per-account lockout already covers targeted guessing; add only a much higher global abuse ceiling/alerts, or key the limiter from a trusted proxy-set header (`X-Real-IP`) that a client cannot forge. With no trusted address, fail open for login availability and rely on per-account lockout rather than letting one caller deny all logins.
3. Move the limiter after minimal body/payload validation is not sufficient by itself; the shared bucket must go.
4. Update `README.md` and the phase-2 doc to the actual limits and this new model.

**Verify:** with `TRUST_PROXY_HOPS=0`, ten failed logins from one client must not stop a different client from logging in; with the trusted-proxy configuration, two source addresses must get independent buckets; a cross-site/unsolicited client must not be able to exhaust another account's attempts; `/api/auth/login` and `/api/auth/mfa` must not consume each other's counters.

### H-2 — MFA is still opt-in; password-only admin sessions remain the default

`admin_users.mfa_enabled` defaults to `0` (`db.ts:203`), existing rows keep `0` after the additive migration, and `POST /api/auth/login` only branches into the MFA challenge when `user.mfa_enabled` is truthy (`login/route.ts:99-118`). Otherwise it creates a full session (`:120-144`). My runtime probe confirmed a seeded owner with `mfa_enabled=0` gets a valid `luxe_admin` cookie and `200` on `/api/admin/messages` with only a password. Even `tests/e2e/mfa.spec.ts:20-26` explicitly begins with a password-only admin login on the dedicated MFA account before enrolment.

`README.md:51` states this limitation plainly, and DECISIONS decision 13 chose opt-in to avoid locking existing accounts out. The trade-off is understood, but it means the original H-3 risk — "single factor protects all PII" — is still live for every unenrolled account, including any legacy owner or agent created before the release. In particular, the panel MFA card is rendered only for `owner` (`admin-dashboard.tsx:454`; API routes reject non-owners with 403), so an **agent has no self-service path in the UI to enrol**; the operator must run `npm run db:mfa -- --email …` for every agent. Until then, one phished or reused agent password exposes read access to every message/reservation, and one owner password exposes destructive actions and exports.

**Fix:** add a server-side enforcement gate for production, e.g. `MFA_ENFORCEMENT=required` (default when `NODE_ENV=production`), so `/api/auth/login` never issues a full session to an account with `mfa_enabled=0`. Either:
- return a restricted enrolment response/token that can only call enrolment (or tell agents to contact the operator), or
- have the operator run the CLI enrolment for every admin first, and make startup/preflight log or fail if any admin row still has `mfa_enabled=0`.

Keep the CLI bootstrap path so a fresh install is not locked out. Give agents an explicit enrolment route or documented operator-only enrolment; do not rely on the owner-only panel card for them.

**Verify:** unenrolled owner and agent password logins must not set `luxe_admin` and must get no admin API access; after CLI enrolment both must require TOTP/recovery code; a preflight check must report zero unenrolled admins on a production database.

### M-1 — One admin account has two lockout buckets (email vs phone)

`login/route.ts:56-65` computes `accountKey` from whichever identifier the caller submitted:

```ts
const accountKey = subjectKey(phone ? `phone:${phone}` : `email:${email}`);
const lock = lockState(accountKey);
```

The password step stores that `account_key` in the challenge (`mfa-service.ts:181-183`), and second-factor failures check and increment `challenge.account_key` (`:212-220`, `:273-282`). An account that has both an email and a phone therefore has two independent 8-failure counters. My probe confirmed: after eight wrong codes on an email challenge, email login was locked, but password login by phone still issued a challenge and the first wrong code returned `401` rather than `429`. Once both buckets are used, the attacker gets up to 16 second-factor attempts per 15-minute window instead of 8, and can repeat across distributed source addresses if a per-IP limiter is bypassed (see H-1). This weakens the stated "8-failure account lockout covers the second step" property.

**Fix:** key second-factor (and password-step) lockout by the resolved account id, e.g. `user:${user.id}`, not by the submitted identifier. Check and record failures against that key once the user row is found; keep an identifier-hashed fallback only for non-existent accounts so unknown-account timing/behaviour stays uniform. Migrate or ignore pre-existing identifier-keyed rows.

**Verify:** eight wrong codes for an account must lock all login identifiers (email and phone) for 15 minutes; an attacker cannot get an additional attempt through the other identifier.

### M-2 — MFA-management password re-auth is not covered by the account lockout

All three owner-only management routes apply one shared limiter keyed by IP:

```ts
// enroll/route.ts:23; confirm/route.ts:30; recovery-codes/route.ts:22
rateLimit(`mfa-manage:${hashIp(getClientIp(request))}`, 10, 15 * 60 * 1000)
```

Wrong current-password attempts only write an audit row (`mfa.reauth_failed`) and return `403 invalid_password`; they never call `recordFailure` or `lockState`. My probe confirmed 10 wrong attempts were allowed, the 11th was `429 rate_limited` by the IP bucket, and the account itself was still not locked. With the default `TRUST_PROXY_HOPS=0` the bucket is also global across all clients: any owner session (or an attacker who has one) can spend ten attempts, legitimate or not, and block the owner from enrolling or regenerating recovery codes for 15 minutes. With `TRUST_PROXY_HOPS` enabled behind a proxy, an attacker with a stolen owner session can rotate source addresses to keep guessing the current password; guessing it lets them start enrolment with their own authenticator or regenerate recovery codes. (An attacker who has already passed MFA still has the session, but password re-auth is the step-up control that is supposed to stop a stolen session from taking over MFA.)

**Fix:** record re-auth failures in a per-user lockout counter (reuse `user:${id}` or a separate `reauth:${id}` key) and return `429 account_locked` after the threshold, independent of IP. Use distinct keys for enrolment, confirmation and recovery-code regeneration; do not share one global bucket. Consider requiring a current TOTP code as well as the password for recovery-code regeneration, since that is a credential-replacement operation.

**Verify:** ten wrong re-auth attempts from rotating addresses must lock re-auth for that owner for 15 minutes; normal password login state is unaffected unless the same account lockout is intentionally shared; a different owner session cannot be blocked by another client's attempts.

### M-3 — Session token is not rotated when MFA is enabled

`confirm/route.ts:88` calls:

```ts
revokeUserSessions(user.id, readCookie(request, SESSION_COOKIE));
```

`revokeUserSessions(userId, exceptToken)` deletes every session **except** the caller's current token (`auth.ts:91-98`). So the session that existed before MFA activation remains valid after MFA activation and keeps its original token. My probe confirmed the same pre-enrolment `luxe_admin` cookie still returned `200` on `/api/admin/mfa` after `confirm`. The CLI path correctly deletes all sessions (`scripts/enroll-mfa.mjs:212`, message at `:228`).

**Impact:** if an attacker stole the owner/agent session before enrolment (or enrolled from a shared/hijacked browser), the attacker retains access after MFA is switched on and never needs the second factor. ASVS session-management guidance expects session rotation or revocation on privilege/authentication changes.

**Fix:** on successful confirmation, revoke **all** sessions including the current one (`revokeUserSessions(user.id)`), then either issue a brand-new session token and set the cookie, or clear `luxe_admin` and require a fresh login through the MFA flow. Keep the recovery-code display response functional either way.

**Verify:** the pre-enrolment cookie must return `401` after confirmation; a newly issued cookie (or a fresh MFA login) must work; other devices' sessions must also be revoked.

### M-4 — CI supply-chain and secret-scan hardening is only partial

The phase-2 audit gate is present (`ci.yml:30-31`: `npm audit --omit=dev --audit-level=high`) and production dependencies are clean (0 vulnerabilities). Remaining gaps from the prior M-9:

- Actions are pinned to mutable tags (`actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4` at `ci.yml:19,22,54,57,73`) rather than commit SHAs.
- No secret-scanning step (the repo contains `.env` patterns, CLI enrol scripts that print secrets to stdout, and E2E traces that may show test credentials).
- Full audit still reports **2 critical + 1 moderate** in dev-only packages (`vitest`/`tinypool`/`@vitest/mocker`); they are not shipped to production, but `npm ci` and tests run them in CI and on developer machines.

**Fix:** pin all GitHub Actions to full commit SHAs (with Dependabot/Renovate for updates), add a secret scanner such as gitleaks to the `verify` job, and schedule the vitest major upgrade in a dedicated change. Keep the existing `permissions: contents: read` and production audit gate.

**Verify:** CI uses SHA-pinned actions, a secret scanning job fails on a planted test token, and `npm audit --omit=dev` remains at 0.

### L-1 — Recovery codes are 50-bit

`generateRecoveryCodes()` (`mfa.ts:184-193`) draws 10 characters from a 32-character alphabet (`RECOVERY_ALPHABET`, `mfa.ts:17`) using `byte & 31`, i.e. exactly 5 bits per character → **50 bits per code**, 10 codes (`RECOVERY_CODE_COUNT`). Codes are Argon2id-hashed before storage (`mfa-service.ts:57-59`, `133-136`), used once (`:253-270`) and invalidated on regeneration, which is the important part. Online guessing is throttled; the residual risk is offline cracking if the DB is stolen with a weak/known salt, or a policy minimum above 50 bits.

**Fix (optional hardening):** make codes 16 characters (80 bits), e.g. `XXXX-XXXX-XXXX-XXXX`, and keep the existing `normalizeRecoveryCode`/UI display logic. Existing 10-character codes can remain valid until regenerated.

**Verify:** a newly generated code has 16 symbols / 80 bits; old codes stop working after regeneration; login accepts the new format.

### L-2 — E2E temp-folder safeguard is weaker than its comment

`tests/e2e/launch.mjs:31-44` says it only allows a directory "under the OS temp folder", but the actual check only requires the basename to start with `luxe-motors-e2e` and the directory to lie outside the repo. It never checks against `os.tmpdir()`. Line 74 then does `fs.rmSync(tempRoot, { recursive: true, force: true })`. If a developer/CI sets `E2E_DB_PATH` to another absolute directory whose basename starts with `luxe-motors-e2e` (e.g. a similarly named project folder outside this repo), it will be deleted recursively.

**Fix:** resolve `os.tmpdir()` and require `path.relative(os.tmpdir(), tempRoot)` to be non-empty, not start with `..`, and not be absolute, in addition to the basename check. Optionally create a unique `mkdtemp` directory per run instead of reusing one fixed name.

**Verify:** `E2E_DB_PATH` pointing outside the OS temp directory is rejected before any delete; the normal Playwright run still starts.

---

## Checked and sound

- **TOTP / replay:** RFC 6238 HMAC-SHA1, 6 digits, 30 s step, ±1 window (`mfa.ts:66-124`); `totp_last_used_step` updated atomically with `WHERE ... < ?` (`mfa-service.ts:244-252`), so the same time step cannot produce two sessions. Tests cover valid/expired/replayed/wrong codes. Micro-race note: a losing concurrent request with the same valid code records a failed attempt; no bypass.
- **TOTP secret encryption:** 32-byte key parsing (hex/base64), AES-256-GCM with random 12-byte IV and 16-byte tag, `v1.` versioned payload (`mfa.ts:138-182`). `MFA_ENCRYPTION_KEY` is required in production and placeholder values are rejected (`:18,140,153-162`); decryption failure fails closed (`mfa-service.ts:236-242`, `mfa/route.ts:103-114`). Dev fallback key is only for non-production.
- **Challenge token:** 32 random bytes, only SHA-256 digest stored (`mfa.ts:200-206`, `mfa-service.ts:175-183`), 5-minute TTL, bound to `user_id` and `account_key`, previous challenges deleted on new challenge (`:178-180`), consumed atomically with `used_at IS NULL` (`:285-293`), cookie `HttpOnly` + `SameSite=Lax` + `Secure` in production (except explicit `COOKIE_SECURE=0` for local HTTP) + `Path=/api/auth`. No session is created before the second factor (`login/route.ts:99-118`); expired/invalid challenge cookie is cleared.
- **Recovery codes:** hashed with Argon2id (`mfa-service.ts:57-59`), single-use via atomic `used_at IS NULL` update (`:261-267`), old codes deleted on regeneration (`:155-159`). Entropy noted in L-1.
- **Enumeration / error messages:** password step returns `invalid_credentials` for unknown user and wrong password with a dummy Argon2 verification (`login/route.ts:82-97`, `auth.ts:34-42`); lock check runs before lookup so lockout responses do not reveal whether an account exists. MFA failures return generic `invalid_code`; no secret/code/recovery material is returned in errors or audit rows.
- **Audit log:** `auth.login`, `auth.login_failed`, `auth.mfa_failed`, `mfa.*` written via `recordAudit` (`audit.ts:19-48`) with actor, target and detail such as `totp`/`recovery`/`locked`/`reauth_failed`; tests assert no code or secret appears. (Caveat: failed-login audit rows may contain the supplied email/phone as `target_id`, which is expected admin audit data.)
- **Admin MFA routes:** every route requires a session, then `isOwner` (agent gets 403), then same-origin CSRF check on POSTs, bounded 4 KB JSON body, current-password re-auth, and `Cache-Control: no-store` on responses that carry status/secrets/recovery codes (`enroll/route.ts:15-28,70`; `confirm/route.ts:22-35,99`; `recovery-codes/route.ts:14-27,70`; `admin/mfa/route.ts:9-15`). Tests cover agent 403, wrong origin 403, wrong password 403, and no-store. Re-auth lockout gap is M-2.
- **Migration:** additive only via `ensureColumns` for existing `admin_users` and new `admin_mfa_challenges` / `admin_recovery_codes` tables with `IF NOT EXISTS` (`db.ts:154-225`); no drops or rewrites of existing rows; `mfa_enabled` defaults to 0 so legacy accounts survive (see H-2 for the security trade-off). CLI `enroll-mfa.mjs` validates key and admin existence before touching state, writes only after a valid TOTP, runs in a transaction, replaces codes/challenges/sessions (`enroll-mfa.mjs:65-73,162-224`), and leaves existing MFA enabled on a failed `--reset`.
- **Maintenance:** daily cleanup deletes used/expired challenges, and `scripts/db-maintenance.mjs`/`maintenance.ts` keep the documented retention rules.
- **E2E isolation:** `playwright.config.ts:11-13` places `E2E_DB_PATH` under `os.tmpdir()/luxe-motors-e2e`; `launch.mjs` seeds throwaway `@luxe-motors.test` accounts with throwaway passwords (`accounts.mjs:1-13`), generates random `IP_HASH_SALT` and `MFA_ENCRYPTION_KEY` per run, forces `COOKIE_SECURE=0` only for the local `127.0.0.1` HTTP test server, starts a local SMTP sink on `127.0.0.1` (`smtp-sink.mjs`), and binds Next to `127.0.0.1` (`launch.mjs:85-130`). Test DB helpers open SQLite `readOnly: true` (`helpers.ts:15-23`). No production database, uploads, backups or SMTP credentials are read or written by the suite. Caveat L-2 on the directory guard.
- **CI / artifact leakage:** `playwright.config.ts:57-67` uploads HTML report always and trace/screenshots only on failure; these can contain throwaway E2E passwords/TOTP secrets/recovery codes from the test run, but those credentials protect only the per-run temp DB. No real customer data or production secret is present in the E2E job (it has no production secrets configured). Artifacts are retained 14 days in GitHub Actions. Do not configure real-production credentials in the E2E job.
- **Headers:** `next.config.ts:18-78` keeps strict security headers, production HSTS, `Cache-Control: no-store` on `/api/*` and `/admin`, and CSP still has the known pre-existing `script-src 'unsafe-inline'` limitation (not introduced here).

## Open risks

1. **Deployment configuration is still trusted to be right (H-1).** `TRUST_PROXY_HOPS=0` causes global auth lockout; `TRUST_PROXY_HOPS>0` without a proxy that overwrites the forwarded header reintroduces bucket rotation via a forged header. Fix H-1 before relying on the rate limiter for availability or brute-force resistance.
2. **Unenrolled admins remain single-factor (H-2).** Opt-in MFA is a documented decision, but any existing owner/agent who has not run enrolment remains exposed to password compromise; agents cannot even self-enrol from the current panel. Treat "zero unenrolled admins" as a pre-launch gate.
3. **Key-loss/lockout operations.** Losing `MFA_ENCRYPTION_KEY` makes every `mfa_enabled` account fail closed at login (`mfa_unavailable`); changing the key after enrolment does the same until re-enrolment. Back up the key separately from the database, document rotation/recovery, and note that `npm run db:mfa -- --reset` requires server/CLI access. There is no self-service disable route by design.
4. **No breach detection or alerting.** Lockouts, failed MFA bursts, re-auth failures and slews of exports are only rows in `audit_log` / console; nobody is paged. The audited events are useful forensics but not detection.
5. **CI artifacts contain throwaway test credentials if a test fails.** The accounts are `.test` only and the DB is deleted per run, but traces/screenshots should still be treated as internal; do not add real secrets to E2E environment variables.
6. **Dev-toolchain advisories and unpinned actions (M-4).** Production dependencies audit clean, but CI/dev machines execute packages with 2 critical + 1 moderate advisories and tag-pinned Actions. Dedicated dependency/action hardening is still recommended.
7. **Pre-existing open items not re-reviewed here:** production CSP nonce (`script-src 'unsafe-inline'`), legal review of privacy/terms, and the other phase-2 "Still open" items remain tracked outside this MFA/E2E review; they are not waived by this report.
