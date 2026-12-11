import { createContainer, createToken } from './di.ts';
import { createRouter } from './router.ts';
import { batch, computed, signal } from './signals.ts';
import { createStore } from './store.ts';
import { v } from './validator.ts';

export interface TestCaseResult {
  name: string;
  status: 'passed' | 'failed';
  durationMs: number;
  error?: string;
}

export interface TestRunReport {
  suiteName: string;
  passed: number;
  failed: number;
  totalDurationMs: number;
  cases: TestCaseResult[];
}

export function expect<T>(actual: T) {
  return {
    toBe(expected: T) {
      if (!Object.is(actual, expected)) {
        throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
      }
    },
    toEqual(expected: unknown) {
      const a = JSON.stringify(actual);
      const b = JSON.stringify(expected);
      if (a !== b) {
        throw new Error(`Expected ${b}, received ${a}`);
      }
    },
    toBeTruthy() {
      if (!actual) {
        throw new Error(`Expected truthy value, received ${JSON.stringify(actual)}`);
      }
    },
    toBeGreaterThan(threshold: number) {
      if (typeof actual !== 'number' || actual <= threshold) {
        throw new Error(`Expected ${String(actual)} to be > ${threshold}`);
      }
    },
    toContain(item: unknown) {
      if (typeof actual === 'string' && typeof item === 'string') {
        if (!actual.includes(item)) {
          throw new Error(`Expected "${actual}" to contain "${item}"`);
        }
        return;
      }
      if (Array.isArray(actual) && actual.includes(item)) return;
      throw new Error(`Expected ${JSON.stringify(actual)} to contain ${JSON.stringify(item)}`);
    },
    toThrow() {
      if (typeof actual !== 'function') {
        throw new Error('toThrow() requires a function');
      }
      let threw = false;
      try {
        (actual as () => void)();
      } catch {
        threw = true;
      }
      if (!threw) {
        throw new Error('Expected function to throw, but it completed without error');
      }
    },
  };
}

export function createTestSuite(suiteName: string) {
  const registered: Array<{ name: string; fn: () => Promise<void> | void }> = [];

  function it(name: string, fn: () => Promise<void> | void) {
    registered.push({ name, fn });
  }

  async function run(): Promise<TestRunReport> {
    const suiteStart = performance.now();
    const cases: TestCaseResult[] = [];
    let passed = 0;
    let failed = 0;

    for (const entry of registered) {
      const caseStart = performance.now();
      try {
        await entry.fn();
        passed += 1;
        cases.push({
          name: entry.name,
          status: 'passed',
          durationMs: Number((performance.now() - caseStart).toFixed(3)),
        });
      } catch (err) {
        failed += 1;
        cases.push({
          name: entry.name,
          status: 'failed',
          durationMs: Number((performance.now() - caseStart).toFixed(3)),
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return {
      suiteName,
      passed,
      failed,
      totalDurationMs: Number((performance.now() - suiteStart).toFixed(2)),
      cases,
    };
  }

  return { it, test: it, run };
}

export async function runBuiltInFrameworkTests(): Promise<TestRunReport> {
  const suite = createTestSuite('@valdevra/core Pro Verification Suite');

  suite.it('Signals coalesce batch() updates into single computed recomputation', () => {
    const a = signal(2);
    const b = signal(3);
    let runs = 0;
    const sum = computed(() => {
      runs += 1;
      return a.get() + b.get();
    });
    expect(sum.get()).toBe(5);
    batch(() => {
      a.set(10);
      b.set(20);
    });
    expect(sum.get()).toBe(30);
    expect(runs).toBe(2);
  });

  suite.it('Router resolves parametric routes and enforces redirect guards', async () => {
    const router = createRouter([
      { path: '/users/:id', loader: ({ params }) => ({ id: params.id }) },
      { path: '/secure', guard: () => ({ allow: false, redirect: '/login' }) },
      { path: '/login', loader: () => ({ ok: true }) },
    ]);
    const user = await router.navigate('/users/dev_99');
    expect(user.params).toEqual({ id: 'dev_99' });
    const blocked = await router.navigate('/secure');
    expect(blocked.path).toBe('/login');
  });

  suite.it('Validator rejects invalid nested shapes and applies defaults', () => {
    const schema = v.object({
      name: v.string().trim().min(2),
      role: v.enum(['admin', 'dev']).default('dev'),
    });
    const ok = schema.safeParse({ name: '  Ada  ' });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe('Ada');
      expect(ok.data.role).toBe('dev');
    }
    const fail = schema.safeParse({ name: 'A' });
    expect(fail.success).toBe(false);
  });

  suite.it('Store supports deterministic undo/redo history snapshots', () => {
    const store = createStore({
      initialState: { count: 0 },
      actions: { inc: (s) => ({ count: s.count + 1 }) },
    });
    store.actions.inc();
    store.actions.inc();
    expect(store.peek().count).toBe(2);
    expect(store.undo()).toBe(true);
    expect(store.peek().count).toBe(1);
    expect(store.redo()).toBe(true);
    expect(store.peek().count).toBe(2);
  });

  suite.it('DI Container resolves dependencies and blocks circular graphs', () => {
    const Config = createToken<{ region: string }>('Config');
    const Service = createToken<{ tag: string }>('Service');
    const container = createContainer()
      .registerValue(Config, { region: 'eu-west-2' })
      .register(Service, (cfg: { region: string }) => ({ tag: `svc:${cfg.region}` }), {
        dependencies: [Config],
      });
    expect(container.resolve(Service).tag).toBe('svc:eu-west-2');

    const A = createToken('A');
    const B = createToken('B');
    container.register(A, () => ({}), { dependencies: [B] });
    container.register(B, () => ({}), { dependencies: [A] });
    expect(() => container.resolve(A)).toThrow();
  });

  return suite.run();
}
