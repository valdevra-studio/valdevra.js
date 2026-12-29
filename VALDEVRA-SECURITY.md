# Valdevra.js (`VWF`) — Security Posture

**Last synchronized:** `2026-12-29` (`ADR-381`)  
Reporting policy lives in [SECURITY.md](./SECURITY.md).

## Defense-in-Depth Controls

- **Shared safe encoding (`src/valdevra/htmlInternals.ts`):** Single source of truth for `escapeHtmlText`, `escapeHtmlAttr`, `escapeJsonForScript`, `isSafeCspNonce`, `safeNonceAttr`, `HTML_COMMENT_RE`, `CONTROL_CHAR_RE`, `HTTP_HIER_RE`, `BAD_HTTP_RE`, `UNSAFE_KEYS`, `hasHttpUserinfo`, and `scanTagEnd` — reused across `view.ts`, `ssr.ts`, `streaming.ts`, `compiler.ts`, `data.ts`, `seoA11y.ts`, `styles.ts`, `viewInterop.ts`, and `security.ts` (`ADR-222`, `ADR-223`).
- **Input & URL hardening:** Untrimmed ASCII control-char rejection, strict `http(s)://` authority checks, credentialed-URL (`user:pass@`) rejection, backslash/protocol-relative blocking, and fail-closed JSON depth caps (`RangeError` past depth `24`/`32`).
- **Browser & transport security:** HTML5-aware `sanitizeHtmlSubset()` and streaming `<template>` close neutralization, CSP nonces, `securityHeaders()`, CSRF `Origin`/`Referer`/`trustProxy` checks, cookie hardening, and `\u2028`/`\u2029` escaping in RSC Flight `E`-frames and inline script JSON.
- **Server & identity security:** DNS-rebinding SSRF checks (`validateOutboundUrlAsync()`), rate limiting, magic-byte upload validation, PBKDF2/TOTP/OTT/JWKS/OAuth2 PKCE, HMAC-SHA256 audit chains, and zero hardcoded backend API keys (`ADR-221`).
- **Static & workflow checks:** `valdevra audit security --strict` (`100/100`), `workflows:check` (`12/12`), read-only CI permissions, and `bun audit`.

## Open Security Actions

- Enable GitHub Dependabot vulnerability alerts and automated security fixes (admin action).
- Independent external security review prior to broad public production adoption.
