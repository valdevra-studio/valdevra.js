# ADR-016: Multi-Format Edge Body Parsing, RFC Content Negotiation, Web Compression & Timeout Middleware

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-001`, `TDR-012`, `TDR-018`, `src/valdevra/edgeHttp.ts`, `src/valdevra/middleware.ts`, `src/valdevra/ssr.ts`, `packages/server/src/adapters.ts`, `packages/types/src/index.ts`

## 1. Context

Category 9 & 12 architectural inspection of `@valdevra/server` (`src/valdevra/edgeHttp.ts` and `src/valdevra/middleware.ts`) identified three Edge/HTTP infrastructure gaps:

1. **JSON-Only Request Body Parsing (`COMPATIBLE`, `SECURE`)**: `createFetchHandler()` previously read non-GET request bodies as text and called `JSON.parse()` unconditionally, rejecting valid `application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`, and binary `application/octet-stream` payloads while lacking integrated upload magic-byte/extension/size validation.
2. **Missing RFC Content Negotiation (`COMPATIBLE`, `PROFESSIONAL`)**: Handlers had no portable zero-dependency helper to rank `Accept` (`type/subtype` > `type/*` > `*/*` + `;q=` weights), `Accept-Encoding`, or `Accept-Language` headers or return RFC `406 Not Acceptable` with `Vary: Accept`.
3. **Missing Response Compression & Request Timeout Middleware (`PERFORMANCE`, `FAST`, `STABILITY`)**: Pipelines and Edge handlers lacked native Web `CompressionStream` (`gzip`/`deflate`) negotiation (`Vary: Accept-Encoding`, `no-transform` & threshold guards, `HEAD`/`204`/`304`/SSE bypass) and leak-free `AbortController` timeout enforcement (`504`/`408` + `Cache-Control: no-store`).

## 2. Decision

1. **Multi-Format `parseRequestBody()` with Integrated Upload Security (`src/valdevra/edgeHttp.ts`)**:
   - Support `application/json` (and `*+json`), `application/x-www-form-urlencoded`, `multipart/form-data`, `text/*`, and raw binary `Uint8Array` payloads in `parseRequestBody()`, enforcing `maxBodyBytes` on both `Content-Length` and actual streamed byte length.
   - Guard against prototype-pollution keys (`__proto__`, `constructor`, `prototype`), enforce `maxFields`, `maxFiles`, and `maxFileBytes`, validate multipart uploads with `validateUploadFile()` (filename sanitization, extension blocklist, magic-byte inspection, MIME allowlist), and surface `files` + `headers` to `EndpointDefinition` handlers.
2. **RFC 9110 Content Negotiation Helpers (`src/valdevra/edgeHttp.ts`)**:
   - Implement `negotiateAccept()`, `negotiateEncoding()`, `negotiateLanguage()`, and `negotiateResponse()` (including `Vary: Accept` and strict `406 Not Acceptable` responses).
3. **Web `CompressionStream` Compression & `AbortSignal` Timeout Middleware (`src/valdevra/middleware.ts`, `src/valdevra/edgeHttp.ts`)**:
   - Add `compress()` (`NamedMiddleware`) and `compressWebResponse()` over standard Web `CompressionStream('gzip' | 'deflate')`, respecting `thresholdBytes`, `q=0` exclusions, `Cache-Control: no-transform`, `HEAD`/`204`/`304`/SSE bypass, and `Uint8Array` emission in `toWebResponse()`.
   - Add `timeout()` (`NamedMiddleware`) racing `next()` with `setTimeout` + `AbortController` (`ctx.state.abortSignal`), clearing timers in `finally`, swallowing post-timeout downstream rejections to prevent unhandled rejections, and wiring `timeoutMs`/`compress` options into `createFetchHandler()`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies; relies purely on Web Fetch, `FormData`, `URLSearchParams`, `AbortController`, and Web `CompressionStream`. |
| **Independent** | Portable across Node.js `v22+`, Cloudflare Workers, Deno Deploy, and Vercel Edge without `node:zlib` or `multer`/`busboy` packages. |
| **Compatible** | Preserves all existing JSON endpoint contracts while unlocking multipart, form-urlencoded, plain text, binary, `HEAD`, and RFC negotiation. |
| **Professional** | Delivers proper `Vary: Accept` / `Vary: Accept-Encoding`, `406`/`413`/`504`/`408` status semantics, and structured `ValdevraHttpError` codes. |
| **Performance** | Streams `Response` compression via `CompressionStream` with configurable byte threshold and skips already-compressed or tiny payloads. |
| **Secure** | Fail-closed upload validation (`INVALID_UPLOAD` via magic bytes & extension blocklist), filename traversal sanitization, `__proto__` field filtering, and strict byte/count caps. |
| **Fast** | Early `Content-Length` rejection avoids buffering oversized uploads; pre-checks skip compression overhead below `thresholdBytes`. |
| **Stability** | Verified with end-to-end gzip/deflate `DecompressionStream` roundtrips, spoofed upload rejection, `AbortSignal` cancellation, and strict `NodeNext` `.d.ts` checks. |
