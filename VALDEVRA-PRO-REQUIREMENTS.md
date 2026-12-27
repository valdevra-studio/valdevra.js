# Valdevra.js (`VWF`) — PRO Requirements Contract Registry

**Last synchronized:** `2026-12-27` (`ADR-326`)  
**Machine Source:** `src/valdevra/analytics/registry.ts` (`FRAMEWORK_REQUIREMENTS` — `53` weighted requirements: `38` Baseline Functionality + `15` Enterprise PRO Contracts)

## 1. Priority & Gate Distribution Summary

| Tier | Total Tracked | Verified Locally | Open External / Environment Gates | Gate Policy |
| --- | ---: | ---: | ---: | --- |
| **`P0` (Critical Core)** | `17` | `17` (`100%`) | `0` | Blocks any `PRO-5` claim or release readiness |
| **`P1` (Core Enterprise PRO)** | `31` | `26` | `5` (`REQ-01-PRO`, `REQ-05-PRO`, `REQ-33-PRO`, `REQ-34-PRO`, `REQ-35-PRO`) | Caps domain/component at `PRO-4` until satisfied |
| **`P2` (Ecosystem & Hardening)** | `5` | `2` | `3` (`REQ-36-PRO`, `REQ-37-PRO`, `REQ-38-PRO`) | Explicit non-blocking ecosystem/external-auth items |
| **`P3` (Advisory)** | `0` | `0` | `0` | — |
| **Total** | **`53`** | **`45`** | **`8`** | Tracked via immutable snapshot diffs |

## 2. All 15 PRO Engineering Requirements (`kind: 'pro'`)

| Req ID | Domain | Priority | Status | PRO Readiness | Contract & Verification Scope | Open Gate / Blocker |
| --- | --- | :---: | --- | ---: | --- | --- |
| `REQ-01-PRO` | `DOM-01` | `P1` | `BLOCKED` | `79.9%` | Enable GitHub Dependabot vulnerability alerts & automated security fixes | Repository admin action on GitHub settings |
| `REQ-02-PRO` | `DOM-02` | `P1` | `VERIFIED` | `100%` | Zero `workspace:` protocol leaks & isolated npm tarball consumer smoke | None locally |
| `REQ-03-PRO` | `DOM-03` | `P0` | `VERIFIED` | `100%` | DI lifetime isolation, captive dependency detection & governance rate/audit controls | None locally |
| `REQ-04-PRO` | `DOM-04` | `P0` | `VERIFIED` | `100%` | Aggregated teardown errors, shutdown drain gating & restartability | None locally |
| `REQ-05-PRO` | `DOM-05` | `P1` | `PARTIAL` | `77.5%` | WAI-ARIA 1.2 keyboard parity, modal focus stack, SSR/DOM sync & multi-browser AT verification | Manual screen-reader / Firefox / WebKit matrix |
| `REQ-06-PRO` | `DOM-06` | `P0` | `VERIFIED` | `100%` | Hydration parity, `RenderHostAdapter` abstraction, CSP nonce escaping & scheduler clear safety | None locally |
| `REQ-07-PRO` | `DOM-07` | `P0` | `VERIFIED` | `100%` | Loop detection, fail-safe scope teardown, `AsyncResource` cancellation & epoch cache fencing | None locally |
| `REQ-28-PRO` | `DOM-28` | `P1` | `VERIFIED` | `100%` | Zero-core-overhead PRO Maturity Analytics, immutable snapshot store, diffing & Studio tab | None locally |
| `REQ-33-PRO` | `DOM-33` | `P1` | `PARTIAL` | `77.5%` | Manual screen-reader / assistive-technology audit & automated AXE sweeps across all modals | Screen-reader (NVDA/VoiceOver/JAWS) assistive sweep |
| `REQ-34-PRO` | `DOM-34` | `P1` | `PARTIAL` | `77.5%` | Persistent database load, multi-hour soak endurance & production SLA validation | External multi-hour production soak / cloud APM load test |
| `REQ-35-PRO` | `DOM-35` | `P1` | `PARTIAL` | `77.5%` | GitHub-hosted Ubuntu CI matrix & live cloud deployment verification | Hosted Ubuntu GitHub CI matrix & live cloud provider pushes |
| `REQ-36-DOCS-PRO` | `DOM-36` | `P1` | `VERIFIED` | `100%` | Authoritative V2/V8.0 architecture, status, maturity tree & analytics docs synced through `ADR-326` | None locally |
| `REQ-36-PRO` | `DOM-36` | `P2` | `PARTIAL` | `77.5%` | npm `1.1.2` registry publish & external consumer verification | Live `@valdevra/valdevra` publish via GitHub Releases & npm Trusted Publishing (OIDC) |
| `REQ-37-PRO` | `DOM-37` | `P2` | `PARTIAL` | `77.5%` | Live external LLM provider verification with user-supplied credentials | Live external OpenAI/Anthropic/Gemini/Ollama API keys |
| `REQ-38-PRO` | `DOM-38` | `P2` | `PARTIAL` | `77.5%` | Authorized live external-provider integration roundtrips (SQL, Redis, S3/R2, Stripe, OIDC) | Live third-party SaaS credentials |

