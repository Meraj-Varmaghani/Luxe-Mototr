# E2E temp-dir cleanup — L-3 follow-up

Date: 2026-12-19 · Repo: `E:\luxe-motors` · Scope: `tests/e2e/` only (no `src/`, `data/`, `backups/`, `uploads/` changes)

## Why

The round-2 security review (`docs/security-review-mfa-e2e-r2-2026-12-17.md`) was CLEARED with one
non-blocking Low, **L-3**: `tests/e2e/global-teardown.mjs` deleted `E2E_RUN_DIR` without re-validating it
with the temp guard. While verifying the fix, a second, older defect showed up: **every full Windows run
left one `luxe-motors-e2e-*` folder behind in `%TEMP%`** (the QA report's "0 leftover folders" did not
reproduce on this host).

## L-3: validation before delete

`global-teardown.mjs` now resolves `E2E_RUN_DIR` through `resolveSafeTempRoot()` (the same guard used by
`launch.mjs` and `cleanup-temp.mjs`) before any `fs.rmSync`:

- folder name must start with `luxe-motors-e2e`,
- it must be strictly inside the resolved `os.tmpdir()` (realpath-checked when it exists),
- it must be outside the working copy.

When validation fails the teardown logs `[e2e] skipping temp cleanup: …` and deletes nothing. The
detached retry helper receives the already-validated path and validates it again on its own.

New `tests/e2e/global-teardown.test.mjs` covers: a valid run folder is removed; a non-matching folder
and a matching folder outside the temp directory are refused and their sentinel file survives.

## Leftover folders: sweep on the next start

Cause (verified with temporary instrumentation): Playwright stops the `webServer` **after** global
teardown, so when teardown runs the SQLite/WAL files are still locked (Windows `EPERM`). The detached
`cleanup-temp.mjs` helper is killed together with the Playwright process before the lock is released,
so the retry loop never finishes. The folder therefore survived every full run.

Fix: `sweepStaleTempRoots()` in `tests/e2e/temp-guard.mjs`, called by `launch.mjs` at start-up (after
the port check, before the current run's folder is created). It deletes `luxe-motors-e2e*` folders from
earlier runs, but:

- every candidate is re-validated with `resolveSafeTempRoot()` before deletion,
- the current run folder is kept,
- folders still in use (locked) are skipped and retried on the next run.

A unit test creates a stale folder, the current folder and an unrelated folder, and asserts only the
stale one is removed.

The sweep assumes no other E2E suite is running against the same OS temp folder on this machine; a
second default run already aborts on the fixed port check (`E2E_PORT`, default 3311) before the sweep.

## Verification (this host, 2026-12-19)

- `npm run typecheck` — clean
- `npm run lint` — clean
- `npm test` — 17 files / 228 tests passed
- `npm run test:e2e:guard` — **9/9 passed** (6 temp-guard + 3 teardown cases)
- `npm run test:e2e` — **18 passed** (1.4 min, fresh production build); second consecutive run logged
  `[e2e] removed 1 leftover temp folder(s) from earlier runs` and again 18 passed
- after each run exactly one folder (the run that just finished) remains in `%TEMP%`
- `data/luxe.db` mtime unchanged (`2026-12-13T23:27:45+03:30`); `backups/`, `uploads/` untouched

## Residual

- At most one folder from the most recent run stays in `%TEMP%` until the next run starts (or the OS
  temp cleaner removes it). It contains only the throwaway SQLite DB, upload/backup folders and test
  accounts; secrets are random per run and live only in the child process environment.
- On POSIX the graceful shutdown path still removes the folder at the end of the run; the sweep is a
  no-op there unless a previous run crashed.
