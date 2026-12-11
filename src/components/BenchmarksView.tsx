import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { runValdevraBenchmarks, type BenchmarkResult } from '../valdevra';

export function BenchmarksView() {
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [running, setRunning] = useState(false);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);

  const executeBenchmarks = async () => {
    setRunning(true);
    // Allow loading skeleton to paint before CPU work
    await new Promise((resolve) => setTimeout(resolve, 40));
    const measured = await runValdevraBenchmarks();
    setResults(measured);
    setLastRunAt(new Date().toLocaleTimeString());
    setRunning(false);
  };

  useEffect(() => {
    void executeBenchmarks();
  }, []);

  const maxOps = results.reduce((max, item) => Math.max(max, item.opsPerSec), 1);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
            Live Runtime Benchmarks
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real micro-benchmarks executed directly in your browser thread against @valdevra/core using performance.now().
          </p>
        </div>

        <div className="flex items-center gap-4">
          {lastRunAt && (
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              Last run: {lastRunAt}
            </span>
          )}
          <button
            type="button"
            onClick={() => void executeBenchmarks()}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{running ? 'Running Suite...' : 'Run Benchmark Suite'}</span>
          </button>
        </div>
      </div>

      {/* Results Table */}
      <div className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {running && results.length === 0 ? (
          <div className="divide-y divide-slate-200 p-6 dark:divide-slate-800">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between py-3">
                <div className="h-4 w-64 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th className="px-6 py-3.5">Benchmark Suite</th>
                  <th className="px-6 py-3.5 text-right">Iterations</th>
                  <th className="px-6 py-3.5 text-right">Elapsed (ms)</th>
                  <th className="px-6 py-3.5 text-right">Throughput (ops/s)</th>
                  <th className="px-6 py-3.5 text-right">Avg Latency (μs)</th>
                  <th className="hidden px-6 py-3.5 md:table-cell">Relative Scale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {results.map((row) => {
                  const pct = Math.max(6, Math.round((row.opsPerSec / maxOps) * 100));
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-6 py-4 font-medium text-slate-900 dark:text-slate-100">
                        {row.suite}
                      </td>
                      <td className="px-6 py-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.iterations.toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.elapsedMs.toFixed(2)}
                      </td>
                      <td className="px-6 py-4 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        {row.opsPerSec.toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.avgLatencyUs.toFixed(3)}
                      </td>
                      <td className="hidden w-48 px-6 py-4 md:table-cell">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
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
