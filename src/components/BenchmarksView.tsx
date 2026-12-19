import { useEffect, useState } from 'react';
import { Download, Play } from 'lucide-react';
import {
  captureBenchmarkSnapshot,
  type BenchmarkMemoryStats,
  type BenchmarkResult,
} from '../valdevra';

type BenchmarkSource = 'browser' | 'server';

export function BenchmarksView() {
  const [source, setSource] = useState<BenchmarkSource>('browser');
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [memoryStats, setMemoryStats] = useState<BenchmarkMemoryStats | null>(null);
  const [runtimeDetail, setRuntimeDetail] = useState<string>('Browser main thread');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [measuredAtIso, setMeasuredAtIso] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [suiteFilter, setSuiteFilter] = useState('');

  const executeBenchmarks = async (target: BenchmarkSource = source) => {
    setRunning(true);
    setErrorMsg(null);
    setExportStatus(null);
    // Allow loading skeleton to paint before CPU work
    await new Promise((resolve) => setTimeout(resolve, 40));

    try {
      if (target === 'server') {
        const res = await fetch('/api/valdevra/benchmarks', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Node benchmark endpoint returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          nodeVersion?: string;
          benchmarks: BenchmarkResult[];
          memory: BenchmarkMemoryStats | null;
          measuredAt: string;
        };
        setResults(data.benchmarks);
        setMemoryStats(data.memory);
        setRuntimeDetail(`Node.js ${data.nodeVersion ?? 'server'} process`);
        setMeasuredAtIso(data.measuredAt);
        setLastRunAt(new Date(data.measuredAt).toLocaleTimeString());
      } else {
        const snapshot = await captureBenchmarkSnapshot();
        let browserMem: BenchmarkMemoryStats | null = snapshot.memory;
        const perfMem = (
          performance as unknown as {
            memory?: { usedJSHeapSize?: number; totalJSHeapSize?: number };
          }
        ).memory;
        if (!browserMem && perfMem && typeof perfMem.usedJSHeapSize === 'number') {
          browserMem = {
            rssMb: 0,
            heapUsedMb: Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(2)),
            heapTotalMb: Number(((perfMem.totalJSHeapSize ?? perfMem.usedJSHeapSize) / (1024 * 1024)).toFixed(2)),
          };
        }
        setResults(snapshot.benchmarks);
        setMemoryStats(browserMem);
        setRuntimeDetail('Browser (performance.now())');
        setMeasuredAtIso(snapshot.measuredAt);
        setLastRunAt(new Date(snapshot.measuredAt).toLocaleTimeString());
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Benchmark execution failed');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    void executeBenchmarks(source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const normalizedFilter = suiteFilter.trim().toLowerCase();
  const filteredResults = normalizedFilter
    ? results.filter(
        (row) =>
          row.id.toLowerCase().includes(normalizedFilter) ||
          row.suite.toLowerCase().includes(normalizedFilter)
      )
    : results;

  const maxOps = filteredResults.reduce((max, item) => Math.max(max, item.opsPerSec), 1);
  const totalElapsedMs = filteredResults.reduce((sum, item) => sum + item.elapsedMs, 0);
  const fastestSuite = filteredResults.reduce<BenchmarkResult | null>(
    (best, row) => (!best || row.opsPerSec > best.opsPerSec ? row : best),
    null
  );

  const handleExportJson = () => {
    if (filteredResults.length === 0) return;
    const payload = {
      framework: 'Valdevra Web Framework Pro',
      target: source,
      runtime: runtimeDetail,
      measuredAt: measuredAtIso ?? new Date().toISOString(),
      ...(normalizedFilter ? { filter: suiteFilter.trim() } : {}),
      totalElapsedMs: Number(totalElapsedMs.toFixed(2)),
      memory: memoryStats,
      benchmarks: filteredResults,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const filename = `valdevra-benchmarks-${source}.json`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setExportStatus(`Exported ${filename}`);
    setTimeout(() => setExportStatus(null), 3000);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-center dark:border-slate-800">
        <div className="min-w-0 max-w-2xl">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
            Live Runtime Benchmarks
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            10-suite micro-benchmarks across signals, routing, validator, middleware, native view SSR, compiler, tag LRU cache, and ISR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          <div
            role="group"
            aria-label="Benchmark execution target"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            <button
              type="button"
              aria-pressed={source === 'browser'}
              onClick={() => setSource('browser')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400 ${
                source === 'browser'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Browser Thread
            </button>
            <button
              type="button"
              aria-pressed={source === 'server'}
              onClick={() => setSource('server')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400 ${
                source === 'server'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Node Server
            </button>
          </div>

          <span
            role="status"
            aria-live="polite"
            className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap dark:text-slate-400"
          >
            {exportStatus
              ? exportStatus
              : running
              ? `Running 10-suite benchmark on ${source}...`
              : lastRunAt
              ? `Last run: ${lastRunAt}`
              : 'Ready to run 10-suite benchmark'}
          </span>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={running || filteredResults.length === 0}
            aria-label="Export benchmark results as JSON"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => void executeBenchmarks(source)}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{running ? 'Running Suite...' : 'Run 10-Suite Benchmark'}</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <section
        aria-label="Benchmark telemetry summary"
        className="mt-6 grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="min-w-0 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Target</p>
          <p className="mt-1 font-mono text-[13px] font-semibold text-slate-900 dark:text-slate-100">
            {runtimeDetail}
          </p>
        </div>
        <div className="min-w-0 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Suites Executed</p>
          <p className="mt-1 font-mono text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {results.length || 10} Suites · {totalElapsedMs.toFixed(1)} ms total
          </p>
        </div>
        <div className="min-w-0 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Peak Throughput</p>
          <p className="mt-1 font-mono text-[13px] font-semibold tabular-nums text-blue-700 dark:text-blue-400">
            {fastestSuite ? `${fastestSuite.opsPerSec.toLocaleString()} ops/s (${fastestSuite.id})` : 'Measuring...'}
          </p>
        </div>
        <div className="min-w-0 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Heap / Memory Footprint</p>
          <p className="mt-1 font-mono text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {memoryStats
              ? memoryStats.rssMb > 0
                ? `${memoryStats.heapUsedMb} MB heap / ${memoryStats.rssMb} MB RSS`
                : `${memoryStats.heapUsedMb} / ${memoryStats.heapTotalMb} MB JS heap`
              : 'Unavailable in current browser engine'}
          </p>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Filter Bar & Results Table */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:max-w-md">
          <label htmlFor="bench-filter-input" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Filter suites
          </label>
          <input
            id="bench-filter-input"
            type="search"
            value={suiteFilter}
            onChange={(e) => setSuiteFilter(e.target.value)}
            placeholder="Filter by suite name or id..."
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus-visible:outline-blue-400"
          />
          {suiteFilter && (
            <button
              type="button"
              onClick={() => setSuiteFilter('')}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Clear
            </button>
          )}
        </div>
        <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          Showing {filteredResults.length} of {results.length} suites
        </p>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {running && results.length === 0 ? (
          <div className="divide-y divide-slate-200 p-6 dark:divide-slate-800">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between py-3">
                <div className="h-4 w-72 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : normalizedFilter && filteredResults.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No benchmark suites matched &ldquo;{suiteFilter.trim()}&rdquo;.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Clear the filter to view all 10 runtime microbenchmarks.
            </p>
            <button
              type="button"
              onClick={() => setSuiteFilter('')}
              className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              aria-label="Runtime benchmark results"
              className="w-full border-collapse text-left text-sm"
            >
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th scope="col" className="px-6 py-3.5">Benchmark Suite</th>
                  <th scope="col" className="px-6 py-3.5 text-right">Iterations</th>
                  <th scope="col" className="px-6 py-3.5 text-right">Elapsed (ms)</th>
                  <th scope="col" className="px-6 py-3.5 text-right">Throughput (ops/s)</th>
                  <th scope="col" className="px-6 py-3.5 text-right">Avg Latency (μs)</th>
                  <th scope="col" className="hidden px-6 py-3.5 md:table-cell">Relative Scale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredResults.map((row) => {
                  const pct = Math.max(6, Math.round((row.opsPerSec / maxOps) * 100));
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-6 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                        <span className="block">{row.suite}</span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{row.id}</span>
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.iterations.toLocaleString()}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.elapsedMs.toFixed(2)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        {row.opsPerSec.toLocaleString()}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.avgLatencyUs.toFixed(3)}
                      </td>
                      <td className="hidden w-48 px-6 py-3.5 md:table-cell">
                        <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-blue-700 transition-all duration-300 dark:bg-blue-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
