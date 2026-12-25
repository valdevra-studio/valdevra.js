import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Play } from 'lucide-react';
import {
  captureBenchmarkSnapshot,
  type BenchmarkMemoryStats,
  type BenchmarkResult,
} from '../valdevra';

type BenchmarkSource = 'browser' | 'server';
type BenchmarkSort = 'default' | 'throughput' | 'latency';

export function BenchmarksView() {
  const [source, setSource] = useState<BenchmarkSource>('browser');
  const [sortMode, setSortMode] = useState<BenchmarkSort>('default');
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [memoryStats, setMemoryStats] = useState<BenchmarkMemoryStats | null>(null);
  const [runtimeDetail, setRuntimeDetail] = useState<string>('Browser main thread');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [measuredAtIso, setMeasuredAtIso] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [suiteFilter, setSuiteFilter] = useState('');
  const runSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
      if (exportTimerRef.current !== null) {
        clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  const executeBenchmarks = useCallback(async (target: BenchmarkSource) => {
    const seq = ++runSeqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setErrorMsg(null);
    setExportStatus(null);
    // Allow loading skeleton to paint before CPU work
    await new Promise((resolve) => setTimeout(resolve, 40));
    if (!isMountedRef.current || seq !== runSeqRef.current || controller.signal.aborted) {
      return;
    }

    try {
      if (target === 'server') {
        const res = await fetch('/api/valdevra/benchmarks', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Node benchmark endpoint returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          nodeVersion?: string;
          benchmarks: BenchmarkResult[];
          memory: BenchmarkMemoryStats | null;
          measuredAt: string;
        };
        if (!isMountedRef.current || seq !== runSeqRef.current) return;
        setResults(data.benchmarks);
        setMemoryStats(data.memory);
        setRuntimeDetail(`Node.js ${data.nodeVersion ?? 'server'} process`);
        setMeasuredAtIso(data.measuredAt);
        setLastRunAt(new Date(data.measuredAt).toLocaleTimeString());
      } else {
        const snapshot = await captureBenchmarkSnapshot({ warmup: true });
        if (!isMountedRef.current || seq !== runSeqRef.current) return;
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
      if (controller.signal.aborted || !isMountedRef.current || seq !== runSeqRef.current) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Benchmark execution failed');
    } finally {
      if (isMountedRef.current && seq === runSeqRef.current) {
        setRunning(false);
      }
    }
  }, []);

  useEffect(() => {
    void executeBenchmarks(source);
  }, [source, executeBenchmarks]);

  const normalizedFilter = suiteFilter.trim().toLowerCase();
  const matchingResults = normalizedFilter
    ? results.filter(
        (row) =>
          row.id.toLowerCase().includes(normalizedFilter) ||
          row.suite.toLowerCase().includes(normalizedFilter)
      )
    : results;

  const filteredResults =
    sortMode === 'throughput'
      ? [...matchingResults].sort((a, b) => b.opsPerSec - a.opsPerSec)
      : sortMode === 'latency'
        ? [...matchingResults].sort((a, b) => a.avgLatencyUs - b.avgLatencyUs)
        : matchingResults;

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
    if (exportTimerRef.current !== null) {
      clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) setExportStatus(null);
    }, 3000);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/90 pb-6 sm:flex-row sm:items-end dark:border-slate-800/90">
        <div className="min-w-0 max-w-2xl">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
            Live Runtime Benchmarks
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            12-suite micro-benchmarks across signals, routing, validator, middleware, native view SSR, virtual windowing, tree inspection, compiler, tag LRU cache, and ISR.
          </p>
        </div>

        <div className="flex w-full items-center gap-2.5 sm:w-auto shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={running || filteredResults.length === 0}
            aria-label="Export benchmark results as JSON"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[40px] sm:flex-initial dark:border-slate-800 dark:bg-[#101520] dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => void executeBenchmarks(source)}
            disabled={running}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[40px] sm:flex-initial dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{running ? 'Running Suite...' : 'Run 12-Suite Benchmark'}</span>
          </button>
        </div>
      </div>

      {/* 2x2 Mobile / 1x4 Desktop Summary Strip */}
      <section
        aria-label="Benchmark telemetry summary"
        className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200/90 bg-slate-200/90 sm:mt-6 lg:grid-cols-4 dark:border-slate-800/90 dark:bg-slate-800/90"
      >
        <div className="min-w-0 bg-white p-3.5 sm:p-5 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Target</p>
          <p className="mt-1 font-mono text-xs font-semibold leading-snug break-words text-slate-950 sm:mt-1.5 sm:text-[13px] dark:text-slate-100">
            {runtimeDetail}
          </p>
        </div>
        <div className="min-w-0 bg-white p-3.5 sm:p-5 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Suites Executed</p>
          <p className="mt-1 font-mono text-xs font-semibold leading-snug tabular-nums text-slate-950 sm:mt-1.5 sm:text-[13px] dark:text-slate-100">
            {results.length || 12} Suites · {totalElapsedMs.toFixed(1)} ms
          </p>
        </div>
        <div className="min-w-0 bg-white p-3.5 sm:p-5 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Peak Throughput</p>
          <p className="mt-1 font-mono text-xs font-semibold leading-snug tabular-nums text-blue-700 sm:mt-1.5 sm:text-[13px] dark:text-blue-400">
            {fastestSuite ? (
              <>
                <span>{fastestSuite.opsPerSec.toLocaleString()} ops/s</span>
                <span className="block text-[11px] font-normal text-slate-500 sm:ml-1.5 sm:inline sm:text-xs dark:text-slate-400">
                  ({fastestSuite.id})
                </span>
              </>
            ) : (
              'Measuring...'
            )}
          </p>
        </div>
        <div className="min-w-0 bg-white p-3.5 sm:p-5 dark:bg-[#101520]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Heap / Memory</p>
          <p className="mt-1 font-mono text-xs font-semibold leading-snug tabular-nums text-slate-950 sm:mt-1.5 sm:text-[13px] dark:text-slate-100">
            {memoryStats
              ? memoryStats.rssMb > 0
                ? `${memoryStats.heapUsedMb} MB heap / ${memoryStats.rssMb} MB RSS`
                : `${memoryStats.heapUsedMb} / ${memoryStats.heapTotalMb} MB JS heap`
              : 'Unavailable in engine'}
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

      {/* Filter & Target Toolbar */}
      <div className="mt-5 flex flex-col justify-between gap-3 sm:mt-6 sm:flex-row sm:items-center">
        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div
            role="group"
            aria-label="Benchmark execution target"
            className="flex w-full items-center gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto dark:bg-slate-800/80"
          >
            <button
              type="button"
              aria-pressed={source === 'browser'}
              onClick={() => setSource('browser')}
              className={`min-h-[40px] flex-1 justify-center rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:focus-visible:outline-blue-400 ${
                source === 'browser'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Browser Thread
            </button>
            <button
              type="button"
              aria-pressed={source === 'server'}
              onClick={() => setSource('server')}
              className={`min-h-[40px] flex-1 justify-center rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:focus-visible:outline-blue-400 ${
                source === 'server'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Node Server
            </button>
          </div>

          <div
            role="group"
            aria-label="Sort benchmark results"
            className="flex w-full items-center gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto dark:bg-slate-800/80"
          >
            {(
              [
                ['default', 'Order'],
                ['throughput', 'Throughput'],
                ['latency', 'Latency'],
              ] as const
            ).map(([modeId, modeLabel]) => (
              <button
                key={modeId}
                type="button"
                aria-pressed={sortMode === modeId}
                onClick={() => setSortMode(modeId)}
                className={`min-h-[40px] flex-1 justify-center rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:flex-initial dark:focus-visible:outline-blue-400 ${
                  sortMode === modeId
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {modeLabel}
              </button>
            ))}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <label htmlFor="bench-filter-input" className="sr-only">
              Filter suites
            </label>
            <input
              id="bench-filter-input"
              type="search"
              value={suiteFilter}
              onChange={(e) => setSuiteFilter(e.target.value)}
              placeholder="Filter suites..."
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-56 sm:flex-initial sm:text-xs dark:border-slate-800 dark:bg-[#101520] dark:text-slate-100 dark:focus-visible:outline-blue-400"
            />
            {suiteFilter && (
              <button
                type="button"
                onClick={() => setSuiteFilter('')}
                className="min-h-[40px] rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs text-slate-500 tabular-nums sm:gap-3 dark:text-slate-400">
          <span role="status" aria-live="polite" className="whitespace-nowrap">
            {exportStatus
              ? exportStatus
              : running
              ? `Running 12-suite benchmark on ${source}...`
              : lastRunAt
              ? `Last run: ${lastRunAt}`
              : 'Ready to run 12-suite benchmark'}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
          <span className="whitespace-nowrap">
            Showing {filteredResults.length} of {results.length} suites
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:border-slate-800/90 dark:bg-[#101520]">
        {running && results.length === 0 ? (
          <div className="divide-y divide-slate-200/80 p-4 sm:p-6 dark:divide-slate-800/80">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-3">
                <div className="h-4 flex-1 rounded bg-slate-200 sm:max-w-xs dark:bg-slate-800" />
                <div className="h-4 w-24 rounded bg-slate-200 sm:w-28 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : normalizedFilter && filteredResults.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No benchmark suites matched &ldquo;{suiteFilter.trim()}&rdquo;.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Clear the filter to view all 12 runtime microbenchmarks.
            </p>
            <button
              type="button"
              onClick={() => setSuiteFilter('')}
              className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 sm:py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="vwf-scrollbar overflow-x-auto">
            <table
              aria-label="Runtime benchmark results"
              className="w-full border-collapse text-left text-sm"
            >
              <thead>
                <tr className="border-b border-slate-200/90 bg-slate-50/70 text-xs font-medium text-slate-600 dark:border-slate-800/90 dark:bg-[#090c12]/60 dark:text-slate-400">
                  <th scope="col" className="px-3.5 py-3 sm:px-6 sm:py-3.5">Benchmark Suite</th>
                  <th scope="col" className="px-3 py-3 text-right sm:px-5 sm:py-3.5">Iterations</th>
                  <th scope="col" className="px-3 py-3 text-right sm:px-5 sm:py-3.5">Elapsed (ms)</th>
                  <th scope="col" className="px-3 py-3 text-right sm:px-5 sm:py-3.5">Throughput (ops/s)</th>
                  <th scope="col" className="px-3 py-3 text-right sm:px-5 sm:py-3.5">Avg Latency (μs)</th>
                  <th scope="col" className="hidden px-6 py-3.5 md:table-cell">Relative Scale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {filteredResults.map((row, index) => {
                  const pct = Math.max(6, Math.round((row.opsPerSec / maxOps) * 100));
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                    >
                      <td className="px-3.5 py-3 font-medium text-slate-900 sm:px-6 sm:py-3.5 dark:text-slate-100">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-[160px] sm:min-w-0">
                            <span className="block">{row.suite}</span>
                            <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">{row.id}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-600 sm:px-5 sm:py-3.5 dark:text-slate-300">
                        {row.iterations.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-600 sm:px-5 sm:py-3.5 dark:text-slate-300">
                        {row.elapsedMs.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-blue-700 sm:px-5 sm:py-3.5 dark:text-blue-400">
                        {row.opsPerSec.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700 sm:px-5 sm:py-3.5 dark:text-slate-300">
                        {row.avgLatencyUs.toFixed(3)}
                      </td>
                      <td className="hidden w-48 px-6 py-3.5 md:table-cell">
                        <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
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
