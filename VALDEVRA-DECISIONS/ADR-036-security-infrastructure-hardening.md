# ADR-036: Security Infrastructure Hardening (HTML/URL Allowlist Tokenization, DNS-Rebinding SSRF, Prototype Guards, CSRF & Signed Webhooks)

- **Status**: Accepted (`Phase 41`)
- **Date**: `2026-12-17`
- **Owner**: Valdevra Architecture Team

## Context

Category 16 security primitives in `src/valdevra/security.ts` (`@valdevra/core/security`) previously relied on regex passes in `sanitizeHtmlSubset()`, lacked standalone `sanitizeUrl()` / prototype-pollution JSON sanitizers / double-submit CSRF token managers / HMAC request & webhook verifiers / bounded sliding rate limiters, did not scrub `Authorization` / `Cookie` credentials across cross-origin SSRF redirect hops or verify DNS-resolved IP records against SSRF rebinding, and exposed only minimal transport headers in `middleware.ts` `securityHeaders()`.

## Decision

1. **Quote/Comment-Safe Allowlist HTML & URL Sanitizer (`src/valdevra/security.ts`, `@valdevra/core/security`)**:
   - Replace regex-based tag stripping in `sanitizeHtmlSubset()` with a deterministic quote/comment-safe state-machine HTML tokenizer and strict tag/attribute/scheme allowlists (`DEFAULT_ALLOWED_HTML_TAGS`, `DEFAULT_TAG_ATTRS`, `DROP_CONTAINER_TAGS`).
   - Drop dangerous containers including inner content via balanced nesting stacks, defeat nested mutation XSS (`<scr<script>ipt>`), prevent quote-embedded `>` breakouts, decode HTML numeric/named entities before scheme inspection, enforce `rel="noopener noreferrer"` on `target="_blank"`, sanitize every `srcset` candidate, and export standalone `sanitizeUrl()`.
2. **SSRF DNS-Rebinding Guard, IPv6 Range Expansion & Redirect Credential Stripping (`security.ts`)**:
   - Expand `expandIpv6Hextets()` / `isPrivateOrReservedHostname()` to catch full IPv6 ULA (`fc00::/7` incl. AWS IMDSv2 `fd00:ec2::254`), link-local (`fe80::/10` with zone ID stripping), NAT64 (`64:ff9b::/96`), 6to4 (`2002::/16`), Teredo (`2001:0::/32`), CGNAT (`100.64.0.0/10` incl. Alibaba metadata `100.100.100.200`), shorthand dotted IPv4, and control/backslash URLs.
   - Add `validateOutboundUrlAsync()` with injectable `resolveDns` fail-closed checking against private/reserved resolved IPs, and automatically strip `authorization`, `proxy-authorization`, and `cookie` headers on cross-origin redirects inside `createSafeFetch()`.
3. **Prototype-Pollution Defense, Timing-Safe Compare, CSRF, Signed Requests & Unified Headers (`security.ts`, `middleware.ts`)**:
   - Add `constantTimeEqual()`, `sanitizeObjectKeys()`, and byte/depth-bounded `safeJsonParse()` (blocking `__proto__`, `constructor`, `prototype`).
   - Add Web Crypto HMAC-SHA256 `createCsrfTokenManager()` (double-submit verification + expiry), `createRequestSigner()` (`t=...,v1=...` replay-bounded HMAC-SHA256/512 webhook signing/verification), portable bounded `createRateLimiter()`, and `buildSecurityHeaders()` (CSP / Report-Only, HSTS object, Permissions-Policy object, COOP, COEP, CORP, `X-DNS-Prefetch-Control`, `Origin-Agent-Cluster`, `X-Permitted-Cross-Domain-Policies`, CRLF injection guard).
   - Integrate `buildSecurityHeaders()` + `hidePoweredBy` and `createRateLimiter()` into `src/valdevra/middleware.ts`, expand `auditSecurityConfig()` diagnostics (CSP `'unsafe-eval'`/`'unsafe-inline'`, HSTS `max-age`, `X-Powered-By`, COOP/CORP, unsigned webhooks), update `@valdevra/types`, `audit.ts`, `server.ts`, `SecurityCacheWorkbench`, and `scripts/verify-pack.mjs`.

## Consequences

- `@valdevra/core/security` remains 100% browser/Edge/Node portable with zero external or `node:*` imports.
- All SSR, streaming DOM, Edge middleware, and Studio endpoints automatically inherit mutation-XSS, entity-encoded URL, DNS-rebinding SSRF, prototype-pollution, and cross-origin header hardening while preserving backward compatibility for all Phase 17 baseline contracts.
