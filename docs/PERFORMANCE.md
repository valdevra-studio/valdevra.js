# Performance Baseline

Use the [Getting Started guide](./GETTING_STARTED.md) for framework setup. This document describes measurements only; it is not an installation or deployment guide.

## Method

Run `npm run benchmark:baseline` to execute the ten built-in microbenchmarks in `src/valdevra/benchmarks.ts`. The baseline runner performs one warm-up suite followed by five serial measured suite runs and reports median, minimum, maximum, coefficient of variation, runtime/host details, and post-run memory. It issues no network requests and sets no throughput or latency target.

Run `npm run build` followed by `npm run benchmark:production-http` for a bounded production-server sample. The script starts the built server on loopback, warms up with ten requests, then runs eight concurrent workers for ten seconds; one request in ten fetches the homepage and the rest fetch the built JavaScript asset. It reports throughput, payload bytes, and p50/p95/p99 latency, and fails on any non-200 or empty response. It makes no external network requests and sets no performance threshold.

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

## Bounded production HTTP sample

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

This is a local loopback static-file smoke, not an HTTP service capacity result: it does not exercise APIs, databases, remote networks, slow clients, CPU/memory ceilings, or long-duration growth. The run-to-run throughput range also shows why these numbers should not be treated as an SLA.

The same runner completed once on the exact Node.js `v20.19.0` minimum with 6,854 successful requests in ten seconds. That single sample is compatibility evidence only and is not compared with the five-sample Node.js 26 results.

## Interpretation and limits

These are reproducible initial microbenchmark and bounded loopback HTTP samples, not a performance guarantee or a controlled before/after comparison. Several microbenchmark suites still have high sample variance, and the HTTP throughput varies across runs; report the ranges and treat all medians as diagnostic only. The samples do not represent production traffic, cold-start behavior, slow clients, long-duration memory growth, or cross-machine comparisons. No performance regression threshold is established. Representative load, resource-bound, and endurance testing remain required before making production performance claims.
