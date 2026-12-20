# Security review — Phase 1 change set

Date: 2026-12-16 · Reviewer: Security (veto) · Mode: read-only
Repo: `E:\luxe-motors` · Commit state: working tree (no git CLI on this host, so no diff hash)

## Verdict

**BLOCKED — two High findings in the reviewed change set (H-1, H-2).**
No Critical findings: no unauthenticated data access, no SQL injection, no stored/reflected XSS, no path traversal in the code present today.

Beyond the merge block, **H-3 and H-4 are High and block any launch that collects real customer data**, together with the Medium findings that touch personal data or consent (M-2, M-3, M-4, M-10).

Inventory wiring (upload/media routes, store rewire) is **not in the tree yet**: second pass pending, not judged here.

## What was reviewed

| Area | Files |
|---|---|
| IP trust, hashing, rate limits | `src/lib/http.ts`, `src/lib/rate-limit.ts`, `.env.example`, `README.md`, the three public POST handlers, `src/app/api/auth/login/route.ts` |
| CSV formula neutralisation | `src/app/api/admin/export/route.ts`, `src/lib/csv.ts` |
| Admin search/paging | `src/app/api/admin/messages/route.ts`, `src/app/api/admin/reservations/route.ts`, `src/lib/store.tsx`, `src/components/admin/admin-dashboard.tsx` |
| Auth, sessions, CSRF, role | `src/lib/auth.ts`, all `src/app/api/admin/**` handlers |
| Contact validation | `src/lib/validation.ts`, `src/lib/phone.ts`, `src/components/contact/contact-section.tsx`, `src/components/booking/booking-provider.tsx` |
| Legal pages vs code | `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, `src/lib/maintenance.ts`, `src/lib/mailer.ts`, `src/lib/site.ts`, consent labels |
| Inventory modules | `src/lib/cars-schema.ts`, `cars-repo.ts`, `cars-seed.ts`, `car-upload.ts`, `car-image-store.ts`, `src/lib/db.ts`, `src/app/api/cars/route.ts`, `src/app/api/admin/cars/**` |
| CI / deps / tests | `.github/workflows/ci.yml`, `package.json`, `src/lib/__tests__/*` |
| Headers | `next.config.ts`, `src/app/layout.tsx` |

## Findings

Severity: Critical / High / Medium / Low. "Veto" = blocks merge per DECISIONS rule 6.

| # | Sev | Veto | Title | Location |
|---|---|---|---|---|
| H-1 | High | **Yes** | Rate limiting collapses to one global bucket, and the alternative trusts a client-writable header | `src/lib/http.ts:62-71`, `login/route.ts:33`, `contact/route.ts:23`, `reservations/route.ts:16`, `.env.example:19-24`, `README.md:48` |
| H-2 | High | **Yes** | A published placeholder salt passes the "is it set" check; the documented prod path stores reversible IP hashes | `src/lib/http.ts:75-85`, `.env.example:17`, `privacy/page.tsx:25` |
| H-3 | High | Prod | No MFA on the admin panel (ASVS L2 2.2.1); single factor protects all PII | `src/lib/auth.ts:17-32`, `src/app/api/auth/login/route.ts:63-69` |
| H-4 | High | Prod | `admin_users.role` is read and never enforced; every authenticated session can export all PII, delete records and wipe inventory, with no audit log | `src/lib/auth.ts:66-102`, `admin/export/route.ts:18-20`, `admin/messages/[id]/route.ts:52-68`, `admin/cars/restore/route.ts:10-17` |
| M-1 | Medium | No | Unbounded JSON bodies on the three public POSTs; the new `readJsonBody` only checks `Content-Length` and is not used there | `contact/route.ts:30-35`, `reservations/route.ts:23-28`, `login/route.ts:40-45`, `src/lib/api-request.ts:6-16` |
| M-2 | Medium | No | "Only an anonymous record remains" is false; the admin list also claims to mask PII but returns the full message body | `privacy/page.tsx:49`, `admin/messages/[id]/route.ts:63-66`, `admin/reservations/[id]/route.ts:67-70`, `admin/messages/route.ts:56-60` |
| M-3 | Medium | No | Newsletter consent is set in code, no double opt-in when SMTP is off, no unsubscribe, and the policy says only the email address is stored | `newsletter-form.tsx:38-45`, `contact/route.ts:55`, `privacy/page.tsx:21` |
| M-4 | Medium | No | Consent is recorded without the policy version; the version string is duplicated as a literal and missing on the booking form | `contact/route.ts:65-87`, `contact-section.tsx:206`, `booking-provider.tsx:359-365`, `privacy/page.tsx:14-16` |
| M-5 | Medium | No | `?limit=1.5` and `?offset=1e308` crash the admin list endpoints with an unhandled 500 | `admin/messages/route.ts:28-29`, `admin/reservations/route.ts:30-31` |
| M-6 | Medium | No | CSV: lone CR and NUL survive server neutralisation; the client writer still has no tab/CR handling; exports ignore the active search and leave no audit record | `admin/export/route.ts:10-16`, `src/lib/csv.ts:10-14`, `admin-dashboard.tsx:221-249` |
| M-7 | Medium | No | Legal pages publish a New York address and a US phone/`.com` email for an `.ir` dealership | `src/lib/site.ts:8-16`, `privacy/page.tsx:61` |
| M-8 | Medium | No | Production CSP still allows `script-src 'unsafe-inline'` (no nonce); JSON-LD injected without `</` escaping | `next.config.ts:32-50`, `src/app/layout.tsx:92-95` |
| M-9 | Medium | No | CI has no dependency-audit gate, no secret scan, actions pinned by tag; 2 critical + 1 moderate advisories in the dev toolchain | `.github/workflows/ci.yml`, `vitest 3.2.7`, `tinypool 1.1.1` |
| M-10 | Medium | No | Rate-limit keys store an unsalted SHA-256 of the visitor's email/phone; the policy says nothing about it and claims salted hashes | `src/lib/rate-limit.ts:47-49`, `privacy/page.tsx:25` |
| L-1 | Low | No | The browser phone rule rejects the Persian digits the server now accepts (booking placeholder even shows them) | `contact-section.tsx:20-24`, `booking-provider.tsx:32-40`, `305` |
| L-2 | Low | No | Chip: `likePattern` escaping is applied in `cars-repo` but not in the admin search, so `%`/`_` act as wildcards | `cars-repo.ts:25`, `admin/messages/route.ts:35` |
| L-3 | Low | No | Destructive admin actions (restore, delete) log to console only and orphan uploaded files | `cars-repo.ts:156-193`, `admin/cars/[slug]/route.ts:65-71` |
| L-4 | Low | No | `cars` table has no CHECKs on brand/price; correctness relies on the Zod layer alone | `db.ts:106-120` |
| L-5 | Low | No | `carImageFilePath` trusts its caller to have validated the name; the pending media route must re-validate | `car-image-store.ts:24-27` |
| L-6 | Low | No | No pixel-dimension cap on uploads: a 5 MB PNG can decode to ~1 GB in a visitor's browser | `car-upload.ts:10`, `33-39` |
| L-7 | Low | No | Verify link travels as a GET query token (proxy logs, browser history); single-use and 48 h expiry are correct | `contact/verify/route.ts:21-58` |

---

## High

### H-1 — One global rate-limit bucket, or a header the client controls

`getClientIp` returns a constant when `TRUST_PROXY_HOPS=0`, and `0` is the shipped default and the value in `.env.example`:

```ts
// src/lib/http.ts:62-71
if (hops === 0) return UNKNOWN_CLIENT;
...
return chain[chain.length - hops] ?? UNKNOWN_CLIENT;
```

Every limiter key is `prefix + hashIp(ip)` (`login/route.ts:33`, `contact/route.ts:23`, `reservations/route.ts:16`), so with hops `0` the whole internet shares one counter:

- **Login:** 10 failed attempts in 15 min from anyone locks the dealership out of its own panel for the rest of the window, repeatable forever. Direct requests only — `isSameOrigin` runs first at `login/route.ts:28`, so a third-party page cannot burn this bucket.
- **Contact and reservations:** the limiter runs **before** the honeypot (`contact/route.ts:23` vs `:43`) and there is **no origin check at all**. A cross-site `<form enctype="text/plain">` POST is a simple request (no preflight), reaches the handler, is counted, then fails JSON parsing. Ten such posts from any page — no bot, no account — disable the dealership's only lead channel for an hour, and the operator sees "rate limited" for real customers.

The other documented option is not safe either. With `TRUST_PROXY_HOPS=1` and no reverse proxy in front (direct `next start`, a tunnel, or nginx passing `$http_x_forwarded_for`), the last chain entry is whatever the client sent, so every request can mint a fresh bucket with a new `X-Forwarded-For`. The code cannot tell these two deployments apart, and neither misconfiguration produces a warning.

**Fix (pick one shape, both are boring):**
1. Trust a header the proxy *sets*, not a position in a list the client can write: have nginx send `proxy_set_header X-Real-IP $remote_addr;` and read only `X-Real-IP` in `getClientIp` (fall back to `UNKNOWN_CLIENT`). Document `TRUST_PROXY_HOPS` as removed.
2. Until then: default `TRUST_PROXY_HOPS` to `1` when `NODE_ENV=production`, refuse to start when it is `0` in production behind a proxy (log once and exit in `instrumentation.register`), and split the counters — keep the per-client limit, and add a separate, much higher global ceiling used only for abuse alerting, never to reject legitimate work. Additionally run the honeypot/time-trap check **before** `rateLimit(...)` on the two public forms so junk traffic cannot consume real quota.

**Verify:** with `TRUST_PROXY_HOPS=0`, curl the contact endpoint 11 times from two different source addresses — the 11th must *not* be 429 for the second address; with a proxy header set, two addresses must get independent buckets; and a cross-site form POST must not consume quota.

### H-2 — The salt check accepts the placeholder the repo ships

```ts
// src/lib/http.ts:75-85
const salt = process.env.IP_HASH_SALT?.trim();
if (salt) return salt;                       // any non-empty string, including the placeholder
```

`.env.example:17` ships `IP_HASH_SALT=change-me-to-a-long-random-string`, and `README.md:47` tells the operator to copy `.env.example` to `.env`. The two documented production steps — copy the env file, set `TRUST_PROXY_HOPS=1` — therefore produce `sha256("change-me-…:" + ip)`: a public constant salt over a 2^32 space, recoverable in minutes on a GPU. That is precisely the case the comment on line 79 says it prevents, and it makes `privacy/page.tsx:25` ("only a SHA-256 hash with a server salt; the IP cannot be reconstructed") false.

Fail-closed on a *missing* salt is correct and I support it. The gap is that "set" is not "secret".

**Fix:** ship `IP_HASH_SALT=` empty in `.env.example`; validate at boot (not lazily on first request) and reject values shorter than 32 chars or matching `/change-me|example|placeholder|secret/i`, with a message naming the generator command. Keep the 500 fail-closed as the last resort.

**Verify:** start with `IP_HASH_SALT=change-me-to-a-long-random-string` in `NODE_ENV=production` — the process must refuse to serve with a clear startup error, and `hashIp` must never fall back.

### H-3 — No MFA (production blocker, not introduced here)

Password-only admin login (`login/route.ts:63-69`). ASVS L2 2.2.1 and my standing brief require MFA for ADMIN and SALES. One phished or reused password exposes every message, reservation and phone number, plus destructive delete and full CSV export. Argon2id parameters (`auth.ts:17-24`) and the timing equaliser (`:38-42`) are correct, so the remaining gap is the second factor.

**Fix:** TOTP (RFC 6238) enrolled per admin, stored as a secret encrypted at rest, required after password success; recovery codes hashed like passwords; rate-limit the second factor with the same limiter. Ship it before real customer data is collected.

**Verify:** login without a code fails; a replayed code fails; a wrong code counts against the limit.

### H-4 — The role is decorative and PII access is unaudited

`role` is selected (`auth.ts:71-82`) and returned to the client (`auth/session/route.ts:13`), but no handler branches on it. Concretely, an `agent` session can:

- download every customer message and reservation as CSV (`admin/export/route.ts:19-20`, full unmasked PII by design),
- delete messages and reservations (`admin/messages/[id]/route.ts:52-68`),
- wipe the whole inventory and restore samples (`admin/cars/restore/route.ts:10-17`).

None of these write an access log; only `console.info("[cars] created …")` style lines exist for cars, and exports are not logged at all. GDPR Art. 5(1)(f) / 30 / 32 expect least privilege and a record of access to personal data.

**Fix:** add `requireRole(user, ["owner"])` to export, delete and restore; those three are owner-only. Return `user.role` to the UI and hide what the role cannot do. Write one audit row per personal-data access (`who`, `what`, `when`, `count`) in an append-only `audit_log` table; export must record the row count it handed out.

**Verify:** an `agent` session gets 403 on all three, and an export leaves one audit row.

---

## Medium

### M-1 — Request bodies are unbounded, and the new helper does not bound them either

The three public POSTs call `await request.json()` directly (`contact/route.ts:32`, `reservations/route.ts:25`, `login/route.ts:42`). Next route handlers do not cap body size, so a single large POST is buffered in memory. The new `readJsonBody` (`api-request.ts:6-16`) checks the declared `Content-Length` first — a chunked request has none (treated as `0`), then `request.text()` buffers the whole body before the length check. So the helper is a parse guard, not a memory guard, and the old routes bypass it anyway.

**Fix:** use one helper everywhere and read the body through a stream loop that stops at `maxBytes` (or rely on `client_max_body_size 64k;` in nginx *and* add the loop). Then call it from contact, reservations and login.

**Verify:** POST 50 MB chunked to `/api/contact` — 413 with flat memory; and a normal submission still returns 201.

### M-2 — "Only an anonymous record remains" is not what the code does

```sql
-- admin/reservations/[id]/route.ts:67-70
SET deleted_at = ?, status = 'deleted',
    customer_name = 'حذف‌شده', customer_contact = '', ip_hash = ''
```

`car_name`, `price`, `preferred_date`, `fulfillment`, `user_agent`, `spam_score` and `created_at` all remain. `user_agent` plus a timestamp is a weak identifier, and a named car plus a date narrows a person further. Messages keep `user_agent`, `spam_score`, `time_trap_ms` and the verify fields. `privacy/page.tsx:49` promises "name, email, phone, message text and IP hash are erased and only an anonymous record remains for counting".

Related: `admin/messages/route.ts:56-60` comments "PII is masked in list responses" but returns the full `message` body, which routinely contains a phone number or an email the visitor typed; `name` is unmasked in both lists.

**Fix:** decide and implement one: (a) hard-delete the row and keep a counter in `app_meta`, or (b) empty `user_agent`, `car_name`, `preferred_date`, `fulfillment` and truncate `message` in the tombstone. Then either truncate `message` in list responses (full text only from the detail route) or drop the masking claim from the comment.

**Verify:** delete a reservation, then `SELECT *` — no field may identify the customer; the list endpoint's body must not contain unmasked contact details.

### M-3 — Newsletter consent and double opt-in

```ts
// newsletter-form.tsx:44
consent: true,
```

The newsletter form posts to `/api/contact` with `consent: true` set in code, name "مشترک خبرنامه" and a fixed message. Consequences: the stored `consent_at` is not evidence of an affirmative checkbox; when SMTP is off, `verificationRequired` is false (`contact/route.ts:55`) so no confirmation email is sent and the address is stored unverified for marketing; there is no unsubscribe link or endpoint anywhere (`unsubscribe` has no matches in `src`). `privacy/page.tsx:21` says the newsletter stores "only the email address", but a `contact_messages` row also stores IP hash, user agent, subject, timestamps and the fixed message.

**Fix:** a dedicated `newsletter_subscribers` table (`email`, `consent_at`, `confirmed_at`, `unsubscribed_at`, `source`), double opt-in required regardless of SMTP state, one-click unsubscribe route with a token, and the policy text updated to name those fields.

**Verify:** subscribing twice does not send twice; an unconfirmed address is never mailed; the unsubscribe link stops future sends.

### M-4 — Consent is stored without the version it accepted

`consent_at` is written (`contact/route.ts:65-87`, `reservations/route.ts:52-70`), no policy version is stored with it, and the version appears as a hand-written literal in one form only (`contact-section.tsx:206`) while the booking form (`booking-provider.tsx:359-365`) names no version and the privacy page owns `POLICY_VERSION` (`privacy/page.tsx:14-16`). The claim "the forms reference that version" (`privacy/page.tsx:57`) is already false for the booking form.

**Fix:** export `POLICY_VERSION` / `POLICY_DATE` from one module (or a DB `app_meta` row), render it in every consent label, and store `consent_version` next to `consent_at` in both tables.

**Verify:** change the constant, submit both forms — the stored rows carry the new version and both labels show it.

### M-5 — Fractional or huge paging values crash the admin lists

```ts
// admin/messages/route.ts:28-29 (same in admin/reservations/route.ts:30-31)
const limit = Math.min(100, Math.max(1, Number(...) || 50));
const offset = Math.max(0, Math.floor(Number(...) || 0));
```

`Math.floor` is applied to `offset` but not to `limit`, and `Number("1e308")` survives. SQLite rejects a REAL bind for LIMIT/OFFSET as `datatype mismatch`, which reaches the caller as an unhandled 500:

```
limit 1.5   -> ERROR: datatype mismatch
limit 50.5  -> ERROR: datatype mismatch
offset 1e308 -> ERROR: datatype mismatch
```

No authorization bypass, but any admin tab (or a link pasted into the panel) can produce a 500 and a stack in the log. `parseCarQuery`/`clampInt` (`cars-schema.ts:156-168`) already solves this correctly.

**Fix:** reuse `clampInt` (or `Math.floor` on limit, cap offset at 1e6) in both admin list routes; they should also reuse `likePattern` so `%`/`_` stop acting as wildcards.

**Verify:** `?limit=1.5`, `?limit=Infinity`, `?offset=1e308`, `?limit=-3` all return 200 with a sane page.

### M-6 — CSV neutralisation gaps

The server cell writer is correct for the classic set — I extracted it from the route and ran the shipped code:

```
equals            "'=1+1"        (neutralised)
plus/minus/at     "'+1+1" "'-1+1" "'@SUM(1+1)"
tab / CR leading  "'\t=1+1" "'\r=1+1"
LF leading        " =1+1"        (becomes a space, safe)
lone CR mid-field "hello\r=HYPERLINK(""http://x"")"   <-- CR survives
NUL then equals   "\u0000=1+1"                        <-- NUL survives
fullwidth equals  "＝1+1"         (not a formula in Excel)
```

I found no payload that breaks out through `= + - @ \t \r` at the start — that part of the fix holds. Two residues: a lone CR (not part of CRLF) is not flattened and lands inside the quoted field, so parsers that treat bare CR as a record separator can start a new row whose first cell begins with `=`; and C0 controls (NUL, VT, FF) pass through untouched. Separately, the client writer used for the inventory export (`src/lib/csv.ts:12`) still checks only `^[=+\-@]` and never flattens newlines — the same bug, one file over.

Export also ignores the active search box (`admin/export/route.ts:32-38` selects everything) and writes nothing to an audit trail, so an operator who searched for one message can download all of them unaware.

**Fix:** in both writers, normalise first (`text.replace(/[\r\n]+/g, " ").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")`), then apply the prefix test. Pass the search term to the export or label the button "export all". Log one audit row per export.

**Verify:** a message containing `hello\r=HYPERLINK("x")` and one containing `\u0000=1+1` produce a single-line cell with no executable prefix in Excel and LibreOffice.

### M-7 — Placeholder business identity on the legal pages

```ts
// src/lib/site.ts:8-16
url: … "https://luxemotors.ir",
phone: "+1-123-456-789",
email: "info@luxemotors.com",
address: { street: "خیابان پنجم، پلاک ۱۲۰", city: "نیویورک", region: "NY", country: "US" },
```

A `.ir` dealership publishing a New York address and a US phone is a false statement on the pages whose whole purpose is legal accuracy (privacy "تماس" section, footer, contact page, JSON-LD `addressCountry: "US"`). Already tracked as open in `DECISIONS.md` line 22; it becomes a launch blocker the moment the policy is presented as binding.

**Fix:** real Iranian address, phone and email in `site.ts`; keep one source so the pages and JSON-LD cannot drift.

**Verify:** grep the built HTML for "نیویورک" and "+1-123" — zero hits.

### M-8 — CSP and JSON-LD

`next.config.ts:37-40` ships `script-src 'self' 'unsafe-inline'` in production. React escapes all rendered data (message bodies, names, car text — checked), so this is defence-in-depth, not an open XSS; but the control named in my brief (nonces, no `unsafe-inline`) is absent, and `layout.tsx:92-95` injects JSON-LD via `dangerouslySetInnerHTML` with plain `JSON.stringify`, which does not escape `</script>`. Today `SITE` is static, so the risk is theoretical; it stops being theoretical the day site identity is editable in the panel.

**Fix:** nonce-based CSP via middleware (Next 16 documents the `nonce` + `headers()` pattern), then drop `'unsafe-inline'`; escape `<` in the JSON-LD payload helper.

**Verify:** production response header has a per-request nonce and no `unsafe-inline` in `script-src`; the page renders without CSP violations (check the browser console and the build).

### M-9 — CI and toolchain vulnerabilities

`.github/workflows/ci.yml` runs typecheck, lint, test, build only. It has `permissions: contents: read` (good) but no `npm audit` gate, no secret scan (gitleaks/trufflehog), and actions are pinned by tag (`@v4`) rather than commit SHA. Tests (89, all passing) cover the pure modules; `http.ts`, `auth.ts`, `rate-limit.ts`, `cars-schema.ts`, `car-upload.ts` and `cars-repo.ts` have no tests at all — the modules where a regression is a security regression.

`npm audit --omit=dev` is clean (0). Full `npm audit` reports the test toolchain:

```
vitest 3.2.7 / @vitest/mocker 3.2.7 / tinypool 1.1.1
2 critical (tinypool: prototype pollution -> RCE), 1 moderate (vitest: path traversal, code injection)
fix: vitest >= 5.1.2 (breaking)
```

Dev-only, not shipped to the server, but a compromised dev or CI machine is a compromised repo.

**Fix:** add two CI steps — `npm audit --omit=dev --audit-level=high` (blocking) and a secret scanner; upgrade vitest to a fixed major in a dedicated PR; pin actions by SHA; add unit tests for `trustProxyHops`, `getClientIp`, `likePattern`/`clampInt`, `stripImageMetadata` and the CSV cell writer (the four payloads above are ready-made cases).

**Verify:** the audit gate fails the build when a High is introduced; the new tests fail if `getClientIp` starts trusting XFF at hops 0.

### M-10 — Unsalted email/phone hash in the rate-limit table

```ts
// src/lib/rate-limit.ts:47-49
return crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 24);
```

Keys such as `contact:email:<96-bit hex>` persist up to 24 h and are a deterministic, unsalted function of an email address or phone number: anyone with the DB can test a candidate list and confirm who submitted. The policy says rate-limit counters are kept "for each IP and each email/phone" (`privacy/page.tsx:25`) but describes only salted IP hashes, so this flow is both unmentioned and weaker than the claim.

**Fix:** `crypto.createHmac("sha256", ipHashSalt()).update(normalised).digest("hex")` — one line, and the policy sentence then holds for both.

**Verify:** the same email under two salts produces different keys; the counter still blocks the 6th submission.

---

## Low

- **L-1 — client rejects what the server now accepts.** `contact-section.tsx:23` and `booking-provider.tsx:37` still use `/^[0-9+\s()-]{8,}$/`, so `۰۹۱۲…` fails in the browser even though `validation.ts:11-19` accepts it — and the booking placeholder at `booking-provider.tsx:305` literally shows Persian digits. Real visitors get "شماره تماس معتبر وارد کنید" and cannot submit. Fix: drop the client regex and call the shared `isContactPhone` rule (export it from `validation.ts`). Verify: type `۰۹۱۲۳۴۵۶۷۸۹` in both forms — accepted, and the row stores the Arabic-digit string as sent.

  Server-side, the widened rule behaves: all-punctuation (`((((((((`, `--------`), 14+ digits, ZWJ and bidi overrides are rejected; Persian/Arabic digits, `+98…`, `021-88771234`, 8–13 digits accepted; 2 MB of `(` rejects in 76 ms and 2 MB of digits in 16 ms, so no ReDoS. It also accepts `12+34+56+78` and phone strings containing newlines/tabs/CR — harmless in SQL and in the CSV writer, but worth `value.replace(/[^\d+\s()-]/g, "")`-style tightening if you want clean data.

- **L-2 — wildcard search.** `cars-repo.ts:25` uses `ESCAPE '\\'` with `likePattern`; the admin message/reservation searches use raw `%${q}%`, so a `%` in the box matches everything. Behaviour, not injection (values are bound). Reuse `likePattern`.

- **L-3 — destructive actions are quiet.** `restoreDefaultCars` deletes every row including admin-created cars (`cars-repo.ts:168`) and leaves their uploaded files orphaned; only a console line records it. Add an audit row and delete the referenced uploads.

- **L-4 — `cars` table lacks CHECKs** on `brand`, `price >= 0`, `discount` range (`db.ts:106-120`). The Zod layer enforces them; the DB is the last line of defence if a new handler forgets.

- **L-5 — `carImageFilePath`** (`car-image-store.ts:24-27`) joins whatever it is given; today's only caller validates first. Make it validate internally before the media route exists.

- **L-6 — no dimension cap.** `car-upload.ts` bounds bytes (5 MB) and structurally validates JPEG/PNG/WebP, drops EXIF/XMP/PNG text chunks correctly, and generates a UUID name — good work. But a 5 MB PNG can decode to a gigapixel image in a visitor's browser. Read IHDR/SOF/VP8X and reject above ~8000 px per side.

- **L-7 — verify token in the URL.** Correctly single-use (token nulled at `contact/verify/route.ts:56`) and 48 h-bounded; it will still land in proxy logs and browser history. Acceptable for a double opt-in; say so in the policy.

---

## Checked and sound

- **SQL:** every value bound; the only interpolated SQL is fixed text (`cars-repo.ts:25`, `admin/messages/route.ts:33`). No injection found in `q`, `slug`, `limit`, `offset`, or the export `type` parameter (allow-listed, `export/route.ts:71-73`).
- **Authorization on the new parameters:** `q`, `limit` and `offset` are read only after the 401 check; unauthenticated callers cannot reach totals or page through data. `/api/cars` is public by design and returns only inventory fields.
- **Slug handling:** `carSlugSchema` (`cars-schema.ts:83`) rejects traversal and oddities; `uniqueSlug` loops 1..50 and raises a typed conflict; a concurrent create can still surface as a generic 500 rather than 409 (cosmetic).
- **Mass assignment:** `z.strictObject` (`cars-schema.ts:43`) blocks injecting `slug`, `created_at` or extra keys.
- **Image paths:** `BUNDLED_IMAGE` / `UPLOADED_IMAGE` (`cars-schema.ts:24-29`) forbid `..`, absolute paths, `data:`/`javascript:` and external URLs, so the inventory cannot be pointed at a third-party host.
- **Upload storage:** UUID name from magic bytes, `0o600`, outside `public/`, under gitignored `data/` (`car-image-store.ts:17-22`). SVG is not accepted, so stored XSS via image is off the table.
- **Sessions:** 256-bit token, only the SHA-256 digest stored, `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`, no `Domain`, server-side invalidation on logout, expired rows purged.
- **Login:** Argon2id (m=19456, t=2, p=1), constant-time-ish equaliser for unknown accounts, one generic error message — no user enumeration. `isSameOrigin` runs before the limiter.
- **CSRF:** every cookie-authenticated mutation calls `isSameOrigin`, and `SameSite=Lax` blocks cross-site POST. The `Origin`-missing allowance (`auth.ts:107`) only helps non-browser clients that already hold the cookie — hardening, not a break (add `Sec-Fetch-Site` and reject missing `Origin` on mutations).
- **Headers:** `X-Content-Type-Options`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, HSTS in production, `/api/*` `no-store`.
- **Functional package:** `npm run typecheck` clean; `npm test` 89/89 in 6 files; `npm audit --omit=dev` 0 vulnerabilities.
- **Fake social proof:** gone — no testimonial/fake-rating strings remain in `src/components`. That also removes fabricated personal data from public pages.
- **Verification completeness:** the contact double opt-in cannot be used to confirm someone else's message (token hashed, single use, 48 h), HTML email bodies are escaped (`mailer.ts:213-219`), and the outbox retains recipient + body for 30 days, which the policy states.

## Not reviewed — second pass pending

- `/media/cars/...` serving route and `/api/admin/cars/upload`: **not in the tree**. When they land, check: authentication + `isSameOrigin`, `CAR_IMAGE_FILE_PATTERN` validation *before* any path join, `Content-Type` from the stored kind, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline; filename=…` with no user-controlled name, immutable caching, byte limit and magic-byte + `stripImageMetadata` enforcement, and a dimension cap.
- Store/UI rewire: `src/lib/store.tsx:239-306` still reads and writes inventory in `localStorage`, while `/api/cars` and the admin car API write SQLite. Two sources of truth today: public pages can show stale inventory and the old dialog writes a car that the server never sees. Not a security defect, but it must land with the upload route or the panel will mislead the operator.
- Legal pages: the versions on disk are still the 2026-12-15 text (`privacy/page.tsx`, `terms/page.tsx`, both timestamped 13:09/13:20), so every statement above is judged against that text. If a rewrite lands, re-check the retention, "anonymous record", newsletter, cookie and identity sentences against the code again.

## Open risks (accepted only by the person, not by me)

1. `TRUST_PROXY_HOPS` remains a manual, unverifiable setting; until the proxy sets a header the app trusts blindly, a misconfiguration is a rate-limit bypass or a global lockout (H-1).
2. No breach-detection or alerting: nothing notices 10 failed logins, a mass export, or a contact-form outage.
3. No encryption at rest: SQLite file and backups are plain, protected only by filesystem permissions (`BACKUP_DIR`, `data/`). ASVS 6.1.1 wants documented encryption for PII at rest; disk-level encryption is the cheap answer.
4. SMTP credentials sit in `.env` and the mail body leaves the server to the hosting provider's SMTP — a processor the policy names generically. A processor agreement (GDPR Art. 28) is a paperwork gap for the lawyer, not a code gap.
5. Legal wording (privacy, terms, consent) needs a lawyer; the pages describe the code accurately in most places, but M-2, M-3, M-4 and M-7 make four statements that are not true today.
