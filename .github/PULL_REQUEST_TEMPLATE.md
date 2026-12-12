## Summary

<!-- Describe what changed and why. -->

## Architectural Impact

- [ ] `@valdevra/types` (zero runtime dependencies)
- [ ] `@valdevra/core` (zero runtime dependencies, zero `node:*`, zero `react`)
- [ ] `@valdevra/react` (browser-safe root `.`, `react-dom/server` isolated in `./server`)
- [ ] `@valdevra/server`
- [ ] `@valdevra/cli`

## Verification Checklist

- [ ] `npm run build:packages`
- [ ] `npm run typecheck:strict && npm run lint`
- [ ] `npm run test:workspaces && npm run test:compatibility`
- [ ] `npm run pack:check`
- [ ] Updated `ROADMAP.md` / `COMPATIBILITY.md` / `CHANGELOG.md` if public APIs changed
