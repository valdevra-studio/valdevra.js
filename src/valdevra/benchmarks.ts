import { batch, computed, signal } from './signals.ts';
import { createRouter } from './router.ts';
import { v } from './validator.ts';
import { createPipeline, cors } from './middleware.ts';

export interface BenchmarkResult {
  id: string;
  suite: string;
  iterations: number;
  elapsedMs: number;
  opsPerSec: number;
  avgLatencyUs: number;
}

export async function runValdevraBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];

  // 1. Signal Propagation Benchmark
  {
    const iterations = 10_000;
    const count = signal(0);
    const doubled = computed(() => count.get() * 2);
    const quadrupled = computed(() => doubled.get() * 2);
    let sink = 0;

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
  {
    const iterations = 5_000;
    const a = signal(1);
    const b = signal(2);
    const sum = computed(() => a.get() + b.get());
    let sink = 0;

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
  {
    const iterations = 10_000;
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
  {
    const iterations = 5_000;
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
  {
    const iterations = 1_500;
    const pipeline = createPipeline()
      .use(cors())
      .use('authContext', async (ctx, next) => {
        ctx.state.requestId = 'req_bench';
        await next();
      });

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

  return results;
}
