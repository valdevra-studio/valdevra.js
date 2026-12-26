# Valdevra.js (`VWF`) — Framework Master Specification

**Version:** `1.1.2` (prepared workspace source release; not yet published to npm)  
**Last synchronized:** `2026-12-26` (`ADR-251`)

## 1. Mission

Valdevra.js is an independent, TypeScript-first, full-stack web framework supporting small sites, interactive SPAs, full-stack applications, modular enterprise systems, and opt-in AI workflows — with **zero external runtime dependencies** across unified public `@valdevra/valdevra` and all `11` private internal `@valdevra/*` workspaces (`12` total).

## 2. Eight Permanent Engineering Values

1. **Lightweight** — Minimal core, 21 granular `@valdevra/core/*` subpaths, tree-shaking (`"sideEffects": false`), zero external runtime deps, enforced minified/gzip browser ESM budgets.
2. **Independent** — Native runtime, DI container, signals DAG, component model, rendering engine, router, compiler, form engine, and security engine without mandatory UI framework dependencies.
3. **Compatible** — Strict TypeScript, modern ESM, CJS interop verified via `createRequire()`, Web Standard `Request`/`Response`/Streams, Node.js `^20.19.0 || >=22.12.0` (root) / `>=20.11.0` (packages), optional React/Express/WS peers.
4. **Professional** — Clear module boundaries, documented ADRs (`VALDEVRA-DECISIONS/`), strict quality gates, and honest verification status labels.
5. **Performance** — Fine-grained reactive updates, keyed LIS reconciliation, single-flight ISR, bounded LRU caches, compiler constant folding/hoisting, and repeatable benchmark baselines.
6. **Secure** — Fail-closed defaults, prototype-pollution guards, HTML5-aware sanitization, CSP nonces, SSRF DNS-rebinding guards, CSRF/Origin checks, PBKDF2/TOTP/JWKS auth, and untrimmed control-char validation.
7. **Fast** — Incremental compiler caching, SSE live reload, code-split Vite 8 builds (`<= 500 kB` entry ceiling), streaming SSR, and bounded server response paths.
8. **Stability** — Lifecycle teardown aggregation, startup rollback, `AbortSignal` cancellation, timer clamping (`<= 2^31 - 1 ms`), deterministic tests, and reproducible tarball verification.

## 3. Taxonomy & Authoritative Records

`FRAMEWORK → DOMAIN (01–36 canonical categories + 37 AI Platform Engine + 38 Integration & Secret Management Engine) → SUBCATEGORY → MODULE → FEATURE → TASK → TEST → VERIFICATION`

- Category & subsystem maps: [VALDEVRA-FRAMEWORK-CATEGORY-MAP.md](./VALDEVRA-FRAMEWORK-CATEGORY-MAP.md), [VALDEVRA-FRAMEWORK-SUBSYSTEM-MAP.md](./VALDEVRA-FRAMEWORK-SUBSYSTEM-MAP.md)
- Architecture & packages: [VALDEVRA-ARCHITECTURE.md](./VALDEVRA-ARCHITECTURE.md), [VALDEVRA-PACKAGE-MAP.md](./VALDEVRA-PACKAGE-MAP.md)
- Dependencies: [VALDEVRA-DEPENDENCY-MAP.md](./VALDEVRA-DEPENDENCY-MAP.md), [VALDEVRA-DEPENDENCY-POLICY.md](./VALDEVRA-DEPENDENCY-POLICY.md)
- Gaps, roadmap, status & gates: [VALDEVRA-GAP-ANALYSIS.md](./VALDEVRA-GAP-ANALYSIS.md), [VALDEVRA-IMPLEMENTATION-ROADMAP.md](./VALDEVRA-IMPLEMENTATION-ROADMAP.md), [VALDEVRA-IMPLEMENTATION-STATUS.md](./VALDEVRA-IMPLEMENTATION-STATUS.md), [VALDEVRA-IMPLEMENTATION-QUALITY-GATES.md](./VALDEVRA-IMPLEMENTATION-QUALITY-GATES.md)
- PRO Analytics & V2 Maturity Reports: [VALDEVRA-ANALYTICS.md](./VALDEVRA-ANALYTICS.md), [VALDEVRA-PRO-REQUIREMENTS.md](./VALDEVRA-PRO-REQUIREMENTS.md), [VALDEVRA-PRO-COMPONENT-TREE.md](./VALDEVRA-PRO-COMPONENT-TREE.md), [VALDEVRA-PRO-MATURITY-REPORT.md](./VALDEVRA-PRO-MATURITY-REPORT.md), [VALDEVRA-COMPONENT-STATUS.md](./VALDEVRA-COMPONENT-STATUS.md), [VALDEVRA-INTEGRATION-MATRIX.md](./VALDEVRA-INTEGRATION-MATRIX.md)
- Quality & operations: [VALDEVRA-TESTING.md](./VALDEVRA-TESTING.md), [VALDEVRA-PERFORMANCE.md](./VALDEVRA-PERFORMANCE.md), [VALDEVRA-SECURITY.md](./VALDEVRA-SECURITY.md), [VALDEVRA-COMPATIBILITY.md](./VALDEVRA-COMPATIBILITY.md), [VALDEVRA-STABILITY.md](./VALDEVRA-STABILITY.md)
- Architecture decisions: [VALDEVRA-DECISIONS/](./VALDEVRA-DECISIONS/) (`ADR-001`–`ADR-251`)
