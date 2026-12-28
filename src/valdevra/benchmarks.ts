import { own, toSafeString } from './runtimeInternals.ts';
import { batch, computed, signal } from './signals.ts';
import { createRouter } from './router.ts';
import { v } from './validator.ts';
import { createPipeline, cors } from './middleware.ts';
import { computeVirtualWindow, defineComponent, h, inspectRenderTree, renderViewToString } from './view.ts';
import { compileValdevraProject, compileValdevraSource, createCompilerCache } from './compiler.ts';
import { createTagCache } from './store.ts';
import { buildStaticSite, createIsrEngine, defineStaticRoute } from './staticRender.ts';

export interface BenchmarkResult {
  id: string;
  suite: string;
  iterations: number;
  elapsedMs: number;
  opsPerSec: number;
  avgLatencyUs: number;
}

export interface BenchmarkMemoryStats {
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
}

export interface BenchmarkSnapshot {
  measuredAt: string;
  benchmarks: BenchmarkResult[];
  memory: BenchmarkMemoryStats | null;
  filter?: string;
  warmup?: boolean;
}

export interface BenchmarkRunOptions {
  filter?: string;
  warmup?: boolean;
}

export interface BenchmarkBudgetThreshold {
  maxTotalElapsedMs?: number;
  maxSuiteElapsedMs?: number;
  minOpsPerSec?: Record<string, number>;
}

export interface BenchmarkBudgetEvaluation {
  passed: boolean;
  totalElapsedMs: number;
  violations: Array<{
    suiteId: string;
    metric: 'totalElapsedMs' | 'elapsedMs' | 'opsPerSec';
    actual: number;
    limit: number;
    message: string;
  }>;
}

export function evaluateBenchmarkBudgets(
  results: readonly BenchmarkResult[],
  budgets: BenchmarkBudgetThreshold = {}
): BenchmarkBudgetEvaluation {
  const safeResults = Array.isArray(results) ? results : [];
  const safeBudgets =
    budgets && typeof budgets === 'object' && !Array.isArray(budgets) ? budgets : {};
  const minOpsMap =
    safeBudgets.minOpsPerSec &&
    typeof safeBudgets.minOpsPerSec === 'object' &&
    !Array.isArray(safeBudgets.minOpsPerSec)
      ? safeBudgets.minOpsPerSec
      : undefined;
  const hasTotalBudget =
    safeBudgets.maxTotalElapsedMs !== undefined &&
    Number.isFinite(safeBudgets.maxTotalElapsedMs) &&
    safeBudgets.maxTotalElapsedMs >= 0;
  const hasSuiteBudget =
    safeBudgets.maxSuiteElapsedMs !== undefined &&
    Number.isFinite(safeBudgets.maxSuiteElapsedMs) &&
    safeBudgets.maxSuiteElapsedMs >= 0;

  const violations: BenchmarkBudgetEvaluation['violations'] = [];
  let rawTotalElapsed = 0;
  for (const item of safeResults) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0) {
      rawTotalElapsed += item.elapsedMs;
    }
  }
  const totalElapsedMs = Number(rawTotalElapsed.toFixed(2));

  if (hasTotalBudget && totalElapsedMs > safeBudgets.maxTotalElapsedMs!) {
    violations.push({
      suiteId: 'all',
      metric: 'totalElapsedMs',
      actual: totalElapsedMs,
      limit: safeBudgets.maxTotalElapsedMs!,
      message: `Total elapsed ${totalElapsedMs} ms exceeded budget ${safeBudgets.maxTotalElapsedMs} ms`,
    });
  }

  for (const item of safeResults) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const suiteId = typeof item.id === 'string' ? item.id : 'unknown';
    const invalidElapsed = !Number.isFinite(item.elapsedMs) || item.elapsedMs < 0;
    if (hasSuiteBudget && (invalidElapsed || item.elapsedMs > safeBudgets.maxSuiteElapsedMs!)) {
      violations.push({
        suiteId,
        metric: 'elapsedMs',
        actual: item.elapsedMs,
        limit: safeBudgets.maxSuiteElapsedMs!,
        message: invalidElapsed
          ? `Suite "${suiteId}" reported invalid elapsedMs (${toSafeString(item.elapsedMs)})`
          : `Suite "${suiteId}" took ${item.elapsedMs} ms (> ${safeBudgets.maxSuiteElapsedMs} ms)`,
      });
    } else if (!hasSuiteBudget && hasTotalBudget && invalidElapsed) {
      violations.push({
        suiteId,
        metric: 'elapsedMs',
        actual: item.elapsedMs,
        limit: safeBudgets.maxTotalElapsedMs!,
        message: `Suite "${suiteId}" reported invalid elapsedMs (${toSafeString(item.elapsedMs)})`,
      });
    }
    const minOps =
      minOpsMap &&
      typeof item.id === 'string' &&
      own.call(minOpsMap, item.id)
        ? minOpsMap[item.id]
        : undefined;
    if (
      minOps !== undefined &&
      Number.isFinite(minOps) &&
      minOps >= 0 &&
      (!Number.isFinite(item.opsPerSec) || item.opsPerSec < minOps)
    ) {
      violations.push({
        suiteId,
        metric: 'opsPerSec',
        actual: item.opsPerSec,
        limit: minOps,
        message: !Number.isFinite(item.opsPerSec)
          ? `Suite "${suiteId}" reported invalid opsPerSec (${toSafeString(item.opsPerSec)})`
          : `Suite "${suiteId}" achieved ${item.opsPerSec} ops/s (< ${minOps} ops/s)`,
      });
    }
  }

  return {
    passed: violations.length === 0,
    totalElapsedMs,
    violations,
  };
}

export async function runValdevraBenchmarks(
  options: BenchmarkRunOptions = {}
): Promise<BenchmarkResult[]> {
  const safeOpts =
    options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const filter = typeof safeOpts.filter === 'string' ? safeOpts.filter.trim().toLowerCase() : '';
  const warmup = safeOpts.warmup === true;
  const shouldRun = (id: string, suite: string): boolean =>
    !filter || id.toLowerCase().includes(filter) || suite.toLowerCase().includes(filter);
  const results: BenchmarkResult[] = [];

  // 1. Signal Propagation Benchmark
  if (shouldRun('signals-propagation', 'Signals DAG Propagation (signal -> 2x computed)')) {
    const iterations = 50_000;
    const count = signal(0);
    const doubled = computed(() => count.get() * 2);
    const quadrupled = computed(() => doubled.get() * 2);
    let sink = 0;
    if (warmup) {
      for (let i = 1; i <= 32; i++) {
        count.set(i);
        sink += quadrupled.get();
      }
      count.set(0);
    }

    const start = performance.now();
    for (let i = 1; i <= iterations; i++) {
      count.set(i);
      sink += quadrupled.get();
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);
    if (sink < 0) throw new Error('Unreachable');

    results.push({
      id: 'signals-propagation',
      suite: 'Signals DAG Propagation (signal -> 2x computed)',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 2. Batched Signal Updates Benchmark
  if (shouldRun('signals-batch', 'Batched Dual-Signal Coalescing')) {
    const iterations = 25_000;
    const a = signal(1);
    const b = signal(2);
    const sum = computed(() => a.get() + b.get());
    let sink = 0;

    if (warmup) {
      for (let i = 0; i < 64; i++) {
        batch(() => {
          a.set(i);
          b.set(i + 1);
        });
        sink += sum.get();
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      batch(() => {
        a.set(i);
        b.set(i + 1);
      });
      sink += sum.get();
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);
    if (sink < 0) throw new Error('Unreachable');

    results.push({
      id: 'signals-batch',
      suite: 'Batched Dual-Signal Coalescing',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 3. Dynamic Route Matching Benchmark
  if (shouldRun('router-match', 'Parametric & Wildcard Route Resolution')) {
    const iterations = 50_000;
    const router = createRouter([
      { path: '/' },
      { path: '/pricing' },
      { path: '/users/:id' },
      { path: '/orgs/:org/projects/:project/deployments/:deployId' },
      { path: '/docs/*slug' },
    ]);

    const paths = [
      '/',
      '/users/usr_8492',
      '/orgs/valdevra/projects/core/deployments/dep_991?env=prod',
      '/docs/guides/zero-config/signals',
    ];

    if (warmup) {
      for (let i = 0; i < 32; i++) {
        router.match(paths[i % paths.length]);
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const m = router.match(paths[i % paths.length]);
      if (!m) throw new Error('Expected route match');
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);

    results.push({
      id: 'router-match',
      suite: 'Parametric & Wildcard Route Resolution',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 4. Zero-Dep Schema Validation Benchmark
  if (shouldRun('schema-parse', 'Nested Object & Array Schema Validation')) {
    const iterations = 25_000;
    const UserSchema = v.object({
      id: v.string().min(3),
      email: v.string().email(),
      role: v.enum(['admin', 'developer', 'viewer']),
      quota: v.number().int().min(1),
      tags: v.array(v.string().min(1)),
    });
    const sample = {
      id: 'usr_101',
      email: 'dev@valdevra.dev',
      role: 'developer',
      quota: 250,
      tags: ['edge', 'pro'],
    };

    if (warmup) {
      for (let i = 0; i < 24; i++) {
        UserSchema.safeParse(sample);
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const res = UserSchema.safeParse(sample);
      if (!res.success) throw new Error('Unexpected validation failure');
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);

    results.push({
      id: 'schema-parse',
      suite: 'Nested Object & Array Schema Validation',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 5. Async Middleware Pipeline Benchmark
  if (shouldRun('middleware-pipeline', 'Async Onion Middleware Dispatch')) {
    const iterations = 7_500;
    const pipeline = createPipeline()
      .use(cors())
      .use('authContext', async (ctx, next) => {
        ctx.state.requestId = 'req_bench';
        await next();
      });

    if (warmup) {
      for (let i = 0; i < 8; i++) {
        await pipeline.handle({ method: 'GET', path: '/api/health' }, (ctx) => {
          ctx.res.body = { ok: true };
        });
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      await pipeline.handle({ method: 'GET', path: '/api/health' }, (ctx) => {
        ctx.res.body = { ok: true };
      });
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);

    results.push({
      id: 'middleware-pipeline',
      suite: 'Async Onion Middleware Dispatch',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 6. Native Component SSR Rendering Benchmark
  if (shouldRun('view-ssr', 'Native View SSR String & Island Render')) {
    const iterations = 7_500;
    const Card = defineComponent<{ title: string; items: string[] }>(
      (props) =>
        h(
          'article',
          { className: 'vwf-card' },
          h('h2', null, props.title),
          h(
            'ul',
            null,
            ...props.items.map((item) => h('li', null, item))
          )
        ),
      { name: 'BenchCard', island: true }
    );
    const items = ['alpha', 'beta', 'gamma', 'delta'];
    let bytes = 0;
    if (warmup) {
      for (let i = 0; i < 8; i++) {
        renderViewToString(h(Card, { title: `Warmup #${i}`, items }));
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const out = renderViewToString(h(Card, { title: `Node #${i}`, items }));
      bytes += out.html.length;
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);
    if (bytes <= 0) throw new Error('Expected rendered view HTML');

    results.push({
      id: 'view-ssr',
      suite: 'Native View SSR String & Island Render',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 7. Standalone Template Compiler Throughput
  if (shouldRun('compiler-transform', 'Template Lowering, Hoist & SourceMap v3 Compile')) {
    const iterations = 500;
    const sampleSrc = `import { h, signal } from '@valdevra/core/signals';
const n = signal(1);
export function MetricCard() {
  const windowMs = 60 * 1000;
  return <vwf-template><section className="card"><h3>Latency</h3><span data-win={windowMs}>{n()}</span></section></vwf-template>;
}`;
    let outLen = 0;
    if (warmup) {
      for (let i = 0; i < 8; i++) {
        compileValdevraSource({ file: `src/Warm${i}.tsx`, source: sampleSrc, target: 'client' });
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const res = compileValdevraSource({
        file: `src/MetricCard${i}.tsx`,
        source: sampleSrc,
        target: 'client',
      });
      outLen += res.code.length;
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);
    if (outLen <= 0) throw new Error('Expected compiler output');

    results.push({
      id: 'compiler-transform',
      suite: 'Template Lowering, Hoist & SourceMap v3 Compile',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 8. Incremental Compiler Cache Hit Benchmark
  if (shouldRun('compiler-cache', 'Incremental Compiler Project Cache Hit')) {
    const iterations = 1_500;
    const cache = createCompilerCache();
    const modules = [
      {
        file: 'src/main.ts',
        source: `import { Card } from './Card'; export function boot() { return Card(); }`,
      },
      {
        file: 'src/Card.tsx',
        source: `export function Card() { return <vwf-template><div><span>Ready</span></div></vwf-template>; }`,
      },
    ];
    // Warm incremental cache once
    compileValdevraProject({ entry: 'src/main.ts', modules, target: 'client', cache });

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const res = compileValdevraProject({ entry: 'src/main.ts', modules, target: 'client', cache });
      if (res.cacheStats.hits < 2) throw new Error('Expected incremental cache hits');
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);

    results.push({
      id: 'compiler-cache',
      suite: 'Incremental Compiler Project Cache Hit',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 9. Bounded Tag LRU Cache Benchmark
  if (shouldRun('tag-cache-lru', 'Bounded Tag LRU Cache Read & Promotion')) {
    const iterations = 25_000;
    const cache = createTagCache({ maxEntries: 512, defaultTtlMs: 60_000 });
    for (let i = 0; i < 256; i++) {
      cache.set(`item:${i}`, { i }, { tags: [`tag:${i % 16}`] });
    }

    if (warmup) {
      for (let i = 0; i < 64; i++) {
        cache.get<{ i: number }>(`item:${i % 256}`);
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const idx = i % 256;
      const got = cache.get<{ i: number }>(`item:${idx}`);
      if (!got.hit) throw new Error('Expected cache hit');
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);

    results.push({
      id: 'tag-cache-lru',
      suite: 'Bounded Tag LRU Cache Read & Promotion',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 10. ISR Route Resolution Benchmark
  if (shouldRun('isr-engine-hit', 'ISR Single-Flight Cache HIT Resolution')) {
    const iterations = 7_500;
    const route = defineStaticRoute({
      path: '/bench',
      mode: 'isr',
      revalidateSeconds: 60,
      title: 'Bench ISR',
      render: () => '<main><h1>Cached ISR</h1></main>',
    });
    const ssg = await buildStaticSite({ routes: [route] });
    const isr = createIsrEngine({ routes: [route], initialArtifacts: ssg.artifacts });

    if (warmup) {
      for (let i = 0; i < 16; i++) {
        await isr.resolve('/bench');
      }
    }

    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const hit = await isr.resolve('/bench');
      if (hit.cacheStatus !== 'HIT') throw new Error('Expected ISR HIT');
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);

    results.push({
      id: 'isr-engine-hit',
      suite: 'ISR Single-Flight Cache HIT Resolution',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 11. Virtual Window Calculation Benchmark (R13.3)
  if (shouldRun('view-virtual-window', 'Virtual Window Range Calculation (10k Rows)')) {
    const iterations = 25_000;
    let sum = 0;
    if (warmup) {
      for (let i = 0; i < 64; i++) {
        sum += computeVirtualWindow({
          itemCount: 10_000,
          scrollTop: (i * 173) % 350_000,
          viewportHeight: 640,
          itemHeight: 36,
          overscan: 3,
        }).visibleCount;
      }
    }
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      const win = computeVirtualWindow({
        itemCount: 10_000,
        scrollTop: (i * 173) % 350_000,
        viewportHeight: 640,
        itemHeight: 36,
        overscan: 3,
      });
      sum += win.endIndex - win.startIndex;
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);
    if (sum <= 0) throw new Error('Expected non-zero virtual window count');
    results.push({
      id: 'view-virtual-window',
      suite: 'Virtual Window Range Calculation (10k Rows)',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  // 12. Render Tree Diagnostics Inspection Benchmark (R13.3)
  if (shouldRun('view-tree-inspect', 'Render Tree Cycle-Safe Inspection')) {
    const iterations = 10_000;
    const Panel = defineComponent<{ children?: unknown }>((p) => h('section', null, p.children as any), {
      name: 'BenchPanel',
    });
    const tree = h(
      Panel,
      null,
      h('header', null, h('h1', null, 'Title')),
      h('ul', null, ...Array.from({ length: 12 }, (_, i) => h('li', { key: i }, `Row ${i}`)))
    );
    let nodes = 0;
    if (warmup) {
      for (let i = 0; i < 32; i++) nodes += inspectRenderTree(tree).nodeCount;
    }
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      nodes += inspectRenderTree(tree).nodeCount;
    }
    const elapsedMs = Math.max(0.01, performance.now() - start);
    if (nodes <= 0) throw new Error('Expected inspected node count');
    results.push({
      id: 'view-tree-inspect',
      suite: 'Render Tree Cycle-Safe Inspection',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      opsPerSec: Math.round((iterations / elapsedMs) * 1000),
      avgLatencyUs: Number(((elapsedMs * 1000) / iterations).toFixed(3)),
    });
  }

  if (filter && results.length === 0) {
    throw new Error(`No benchmark suites matched filter "${options.filter}".`);
  }

  return results;
}

export async function captureBenchmarkSnapshot(
  options: BenchmarkRunOptions = {}
): Promise<BenchmarkSnapshot> {
  const benchmarks = await runValdevraBenchmarks(options);
  let memory: BenchmarkMemoryStats | null = null;
  const nodeProcess = (
    globalThis as {
      process?: { memoryUsage?: () => { rss: number; heapUsed: number; heapTotal: number } };
    }
  ).process;
  if (nodeProcess && typeof nodeProcess.memoryUsage === 'function') {
    const usage = nodeProcess.memoryUsage();
    memory = {
      rssMb: Number((usage.rss / (1024 * 1024)).toFixed(2)),
      heapUsedMb: Number((usage.heapUsed / (1024 * 1024)).toFixed(2)),
      heapTotalMb: Number((usage.heapTotal / (1024 * 1024)).toFixed(2)),
    };
  }
  return {
    measuredAt: new Date().toISOString(),
    benchmarks,
    memory,
    ...(options.filter?.trim() ? { filter: options.filter.trim() } : {}),
    ...(options.warmup === true ? { warmup: true } : {}),
  };
}

