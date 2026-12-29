# Performance Baseline

Use the [Getting Started guide](./GETTING_STARTED.md) for framework setup. This document describes measurements only; it is not an installation or deployment guide.

## Method

Run `npm run benchmark:baseline` to execute the twelve built-in microbenchmarks in `src/valdevra/benchmarks.ts` (the initial historical sample tables below record the original ten suites before `view-virtual-window` and `view-tree-inspect` were added). The baseline runner performs one warm-up suite followed by five serial measured suite runs and reports median, minimum, maximum, coefficient of variation, runtime/host details, and post-run memory. It issues no network requests and sets no throughput or latency target.

Run `npm run build` followed by `npm run benchmark:production-http` (optional `--duration-ms=<1000..120000>` and `--concurrency=<1..64>`) for a bounded production-server sample. The script starts the built server on loopback, warms up with ten requests across HTML, JSON APIs, and the built JavaScript asset, then runs eight concurrent workers (by default for ten seconds) across homepage (`10%`), live JSON endpoints & readiness probes (`/api/valdevra/health`, `/api/valdevra/runtime`, and `/readyz`, `30%`), and the built JavaScript asset (`60%`), plus a post-run `/api/valdevra/metrics` Prometheus check. It reports throughput, payload bytes, per-workload p50/p95/p99 latency, first-half vs. second-half p95 stability, and child server RSS memory delta, failing on any non-200, non-JSON API, or empty response. It makes no external network requests and sets no performance threshold.

## Initial local sample

Measured **2026-12-18 08:43 UTC** on Windows `10.0.26300`, Node.js `v22.24.0`, x64, 13th Gen Intel Core i3-1315U, 8 logical CPUs. One process, one concurrent benchmark, one warm-up, five measured samples. Memory after the runs: RSS `129.50 MB`, heap used `21.88 MB`; this is an endpoint reading, not a peak-memory measurement.

| Suite | Iterations/sample | Median ops/s | Sample range ops/s | Median latency (µs) | CV ops/s |
|---|---:|---:|---:|---:|---:|
| Signals DAG propagation | 50,000 | 1,350,483 | 899,818–1,562,310 | 0.740 | 19.85% |
| Batched signal updates | 25,000 | 1,470,346 | 948,072–1,571,023 | 0.680 | 18.39% |
| Router matching | 50,000 | 198,112 | 172,680–313,379 | 5.048 | 27.24% |
| Schema parsing | 25,000 | 1,772,333 | 595,163–2,041,066 | 0.564 | 41.02% |
| Middleware pipeline | 7,500 | 166,442 | 91,061–277,421 | 6.008 | 38.34% |
| Native view SSR | 7,500 | 102,317 | 66,130–138,444 | 9.774 | 29.00% |
| Compiler transform | 500 | 4,158 | 3,395–6,980 | 240.496 | 33.37% |
| Compiler cache hit | 1,500 | 21,996 | 11,496–29,313 | 45.462 | 30.56% |
| Tag-cache LRU read | 25,000 | 1,984,001 | 1,339,463–2,526,503 | 0.504 | 21.43% |
| ISR cache hit | 7,500 | 297,121 | 134,913–305,609 | 3.366 | 32.25% |

## Bounded Linux sample (microbenchmarks + mixed HTTP/JSON/RSS)

Measured **2026-12-18 11:19 UTC** on Linux `4.19.0-gvisor`, Node.js `v22.24.0`, x64, 4 logical CPUs. Baseline runner memory after the runs: RSS `233.08 MB`, heap used `16.50 MB`.

| Suite | Iterations/sample | Median ops/s | Sample range ops/s | Median latency (µs) | CV ops/s |
|---|---:|---:|---:|---:|---:|
| Signals DAG propagation | 50,000 | 927,674 | 712,860–1,028,282 | 1.078 | 13.05% |
| Batched signal updates | 25,000 | 1,095,055 | 766,158–1,145,016 | 0.913 | 16.71% |
| Router matching | 50,000 | 278,672 | 240,725–297,525 | 3.588 | 7.55% |
| Schema parsing | 25,000 | 1,254,073 | 1,119,553–1,539,524 | 0.797 | 12.00% |
| Middleware pipeline | 7,500 | 199,885 | 168,242–212,119 | 5.003 | 10.28% |
| Native view SSR | 7,500 | 78,542 | 76,100–91,010 | 12.732 | 7.35% |
| Compiler transform | 500 | 4,120 | 3,920–4,450 | 242.694 | 5.66% |
| Compiler cache hit | 1,500 | 21,818 | 18,666–25,233 | 45.833 | 12.87% |
| Tag-cache LRU read | 25,000 | 1,651,830 | 848,948–2,580,123 | 0.605 | 36.36% |
| ISR cache hit | 7,500 | 197,308 | 152,768–272,270 | 5.068 | 22.67% |

Mixed HTTP + JSON API sample on the same Linux host (`8` loopback workers, `10s`): `8,157` requests (`815.1 req/s`), `2,519.0 MiB` transferred, `0` failed requests. Half-split `p95` latency: `19.84 ms` (first half) vs. `17.49 ms` (second half). Child server RSS moved from `153.09 MiB` to `222.06 MiB` (`+68.97 MiB` delta).

| Workload | Requests | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| Homepage HTML (`/`) | 818 | 6.20 ms | 14.37 ms | 19.24 ms |
| JSON API (`/api/valdevra/health`, `/api/valdevra/runtime`) | 1,635 | 3.13 ms | 9.81 ms | 13.99 ms |
| Built JavaScript asset | 5,704 | 11.06 ms | 20.01 ms | 25.92 ms |

## Bounded production HTTP sample (Windows baseline)

Five ten-second samples were run on Windows `10.0.26300`, Node.js `v26.15.0`, x64, 13th Gen Intel Core i3-1315U, 8 logical CPUs. Each used eight loopback workers and a ten-request warm-up. Across 44,602 requests there were no failures. Results are medians across the five runs; ranges show the observed minimum and maximum among those runs.

| Metric | Median | Sample range |
|---|---:|---:|
| Throughput | 876.1 req/s | 795.4–1,063.2 req/s |
| Homepage p50 | 5.60 ms | 4.62–6.70 ms |
| Homepage p95 | 16.71 ms | 13.37–18.20 ms |
| Homepage p99 | 22.89 ms | 17.99–24.92 ms |
| JavaScript asset p50 | 7.81 ms | 6.79–9.09 ms |
| JavaScript asset p95 | 20.77 ms | 16.43–21.73 ms |
| JavaScript asset p99 | 28.55 ms | 21.67–30.13 ms |

This is a local loopback smoke, not an HTTP service capacity result: it does not exercise persistent database queries, remote networks, slow clients, or multi-hour endurance soak testing. The run-to-run throughput range also shows why these numbers should not be treated as an SLA.

The same runner completed once on the exact Node.js `v20.19.0` minimum with 6,854 successful requests in ten seconds. That single sample is compatibility evidence only and is not compared with the five-sample Node.js 26 results.

## Interpretation and limits

These are reproducible initial microbenchmark and bounded loopback HTTP samples, not a performance guarantee or a controlled before/after comparison. Several microbenchmark suites still have high sample variance, and the HTTP throughput varies across runs; report the ranges and treat all medians as diagnostic only. The samples do not represent production traffic, cold-start behavior, slow clients, long-duration memory growth, or cross-machine comparisons. No performance regression threshold is established. Representative database/API load, resource-bound, and multi-hour endurance testing remain required before making production performance claims.
