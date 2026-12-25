## Summary

<!-- Describe what changed and why. -->

## Scope and User Impact

- What behavior or API changes?
- Are any changes breaking, security-sensitive, or runtime-specific?

## Architectural Impact

- [ ] `@valdevra/types` (zero runtime dependencies)
- [ ] `@valdevra/core` (zero runtime dependencies, zero `node:*`, zero `react`)
- [ ] `@valdevra/ai-*` (`ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals`; zero external runtime dependencies)
- [ ] `@valdevra/react` (browser-safe root `.`, `react-dom/server` isolated in `./server`)
- [ ] `@valdevra/server`
- [ ] `@valdevra/cli`

## Verification Checklist

- [ ] `npm run build:packages`
- [ ] `npm run typecheck:strict && npm run lint`
- [ ] `npm run test:workspaces && npm run test:compatibility`
- [ ] `npm run pack:check`
- [ ] Updated `ROADMAP.md` / `COMPATIBILITY.md` / `CHANGELOG.md` if public APIs changed
- [ ] `npm run docs:check` if documentation or examples changed
- [ ] No secrets, generated build artifacts, or unsupported production-readiness claims are included

## Risks or Follow-up

<!-- Record external validation that was not performed, known limitations, or "None". -->
