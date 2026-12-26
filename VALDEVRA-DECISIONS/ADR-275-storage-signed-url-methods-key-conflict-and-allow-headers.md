# ADR-275: Storage Signed-URL HTTP Method Allowlist, Key/Path Conflict Guard & RFC 9110 `Allow` Headers

- **Date:** 2026-12-26
- **Status:** Accepted & Verified

## Context

An audit of `src/valdevra/storage.ts` (`createHttpHandler`) and `src/valdevra/graphql.ts` (`createGraphqlHandler`) found four HTTP semantics and authorization gaps (all inside `@valdevra/server`, zero impact on the `@valdevra/core` `150.00 KB` gzip budget):

1. **Signed-URL HTTP method fallback (`src/valdevra/storage.ts`)**: `expectedAction` defaulted any method other than `PUT`/`POST` to `'read'`, so `DELETE`, `PATCH`, and `OPTIONS` carrying a valid read token served file bytes (`200`) instead of returning `405 Method Not Allowed`.
2. **Conflicting path and query object keys (`src/valdevra/storage.ts`)**: When both `?key=...` and a URL path tail were present and disagreed, `keyQuery` silently won without rejecting the ambiguous request.
3. **Unnormalized `allowedMimeTypes` (`src/valdevra/storage.ts`)**: Compared raw lowercased entries against `normalizeMime(content-type)`, causing entries with parameters such as `'text/plain; charset=utf-8'` to reject matching `'text/plain'` uploads.
4. **Missing RFC 9110 §15.5.6 `Allow` headers on `405` responses**: Both direct storage routes (`storage.ts`) and unsupported GraphQL HTTP methods (`graphql.ts`) returned `405` without `Allow` headers.

## Decision

1. In `src/valdevra/storage.ts`:
   - Return `400` (`INVALID_KEY`) when both `?key=` and URL path tail are non-empty and differ.
   - Strictly map `GET`/`HEAD` -> `'read'` and `PUT`/`POST` -> `'write'` on signed-URL requests; return `405` with `Allow: GET, HEAD, PUT, POST` for all other methods.
   - Normalize `claims.allowedMimeTypes` with `normalizeMime()`.
   - Emit `Allow: GET, HEAD, PUT, POST, DELETE` on direct-route `405` responses.
2. In `src/valdevra/graphql.ts`:
   - Emit `Allow: GET, POST` on unsupported-method `405` responses.
3. Add a regression test in `packages/server/src/server.test.ts`.

## Consequences

- `DELETE`, `PATCH`, `OPTIONS`, and other unsupported methods on signed storage URLs fail closed with `405` and `Allow`.
- Ambiguous requests combining conflicting path and `?key=` parameters are rejected cleanly with `400`.
- Workspace test count increases from `445` to `446` (`418` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`), ADR count increases from `265` to `266`, and verified Markdown docs increase from `335` to `336`.
