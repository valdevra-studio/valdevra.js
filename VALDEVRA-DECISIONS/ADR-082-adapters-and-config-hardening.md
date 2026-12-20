# ADR-082: Adapters & Config Hardening

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/adapters.ts`, `src/valdevra/config.ts`, `packages/core/src/core.test.ts` (Phase 86)

## Context

Systematic auditing of the adapter and project-scaffolding modules uncovered several reliability and safety defects:

1. **`adaptSqlPool().transaction()` client leak on `BEGIN` failure**: `client.query('BEGIN')` ran before the `try/finally` block, so a failed `BEGIN` leaked the checked-out connection without calling `release()`.
2. **`authenticateWithProvider()` Bearer scheme edge cases**: `Authorization` matched `'Bearer '` case-sensitively (rejecting RFC 7235 `'bearer <token>'`) and forwarded whitespace-only tokens (`'Bearer    '`) to `provider.verifyToken('')`.
3. **`adaptRedisLikeCache().set()` `undefined` serialization**: `JSON.stringify(undefined)` returns `undefined`, passing a non-string value to Redis `client.set`.
4. **Unescaped code generation in `generateConfigSource()` and `generateProjectFiles()`**: `appName`, `entry`, `target`, and `routing` were interpolated inside single-quoted string literals without escaping quotes, backslashes, or newlines.
5. **Offline core bundle helper parity**: Generated `v.object()` read `record[k]` without an own-property guard, and generated `createRouter().navigate()` did not strip `#hash` fragments.
6. **ZIP UTF-8 filename portability**: `buildZipArchive()` wrote `0` for general-purpose bit flag bit 11 (`0x0800`) in local and central directory headers.

## Decisions

1. Move `await client.query('BEGIN')` inside `try` in `adaptSqlPool().transaction()`, track `begun`, skip `ROLLBACK` when `BEGIN` failed, and always `release()` in `finally`.
2. Match `/^Bearer\s+(.*)$/i` in `authenticateWithProvider()` and return `401` immediately when the trimmed token is empty.
3. Coalesce `JSON.stringify(value) ?? 'null'` in `adaptRedisLikeCache().set()`.
4. Use a single-quote safe escaper `sq()` (escaping `\`, `'`, `\r`, `\n`, `\u2028`, `\u2029`) for interpolated string literals in `generateConfigSource()` and `generateProjectFiles()`, preserving idiomatic single-quoted TypeScript literals.
5. Guard `v.object` reads with `Object.prototype.hasOwnProperty.call(record, k)` and strip both `?` and `#` via `rawPath.split(/[?#]/, 1)` in the offline bundle.
6. Set general-purpose flag `0x0800` in both local and central directory headers in `buildZipArchive()`.

## Consequences

- Pool connections are never leaked when transaction startup fails.
- Auth provider middleware follows RFC 6750/7235 Bearer parsing consistently with `bearerAuth()`.
- Generated configs/projects are syntactically valid and immune to quote/newline breakout.
- Non-ASCII paths inside exported ZIP archives decode cleanly as UTF-8 across standard archive readers.
