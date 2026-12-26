# ADR-266: Storage Key Untrimmed Control-Char Guard, Signed URL Protocol Check, and IPv6 Dev/Preview Base Host Handling

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/storage.ts`, `src/valdevra/cli.ts`, `packages/server/src/server.test.ts`, `packages/cli/src/cli.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

An audit of `new URL(...)`, `decodeURIComponent(...)`, redirect validation, and `Object.assign(...)` merge sites across `src/valdevra/{router,storage,edgeHttp,cli,integrations,env,telemetry}.ts` confirmed that existing redirect/CSRF/percent-decoding and `Object.assign` paths are already hardened, while uncovering three concrete defects:

1. **Untrimmed control-character bypass in `normalizeStorageKey()` (`src/valdevra/storage.ts`)**: `rawKey.trim()` executed before checking `/[\x00-\x1f\x7f\\]/`, allowing keys with leading/trailing ASCII control characters such as `"report.pdf\n"`, `"\rreport.pdf"`, or `"\treport.pdf"` to pass validation.
2. **Protocol check gap for `URL` instances in `verifySignedUrl()` (`src/valdevra/storage.ts`)**: String URLs were restricted to `http://` or `https://` via `HTTP_HIER_RE`, whereas `URL` object inputs bypassed protocol validation and only checked `username`/`password`.
3. **IPv6 base URL crash in CLI dev and preview servers (`src/valdevra/cli.ts`)**: Constructing ``new URL(req.url ?? '/', `http://${host}`)`` threw `TypeError` when bound to bare IPv6 literals such as `--host ::1` or `--host ::`, returning HTTP `400 Invalid request URL` on every request.

## Decision

1. **Validate untrimmed storage keys (`src/valdevra/storage.ts`)**: Check `CONTROL_CHAR_RE.test(rawKey)` **before** calling `rawKey.trim()` in `normalizeStorageKey()`, keeping backslash and `%00` checks on `trimmed`.
2. **Enforce HTTP(S) protocol on all `verifySignedUrl()` inputs (`src/valdevra/storage.ts`)**: Reject `parsed.protocol !== 'http:' && parsed.protocol !== 'https:'` alongside `parsed.username || parsed.password` for both string and `URL` object inputs.
3. **Bracket bare IPv6 literals in `cli.ts` (`src/valdevra/cli.ts`)**: Added `formatUrlBaseHost(host)` and reused it at both preview and dev server `new URL(...)` call sites.
4. **Regression tests**:
   - Added `ADR-266` test in `packages/server/src/server.test.ts` verifying `normalizeStorageKey()` rejects untrimmed control characters and `verifySignedUrl()` rejects `file://` and `ftp://` `URL` objects while accepting valid signed `https://` `URL` objects.
   - Added `ADR-266` test in `packages/cli/src/cli.test.ts` enforcing `formatUrlBaseHost(host)` usage at both dev/preview URL construction sites.

## Consequences

- `normalizeStorageKey()` now fails closed on untrimmed ASCII control characters.
- `verifySignedUrl()` applies identical HTTP(S) protocol enforcement to string and `URL` inputs.
- CLI dev and preview servers handle bare IPv6 hosts (e.g., `::1`, `::`) without returning spurious `400` responses.
- Workspace tests advance from `431` to **`433`** (`407` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `256` to **`257`** (`snap-0002-adr-266`, `327` verified Markdown files). External/manual gates remain honestly open at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
