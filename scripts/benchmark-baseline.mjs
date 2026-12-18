import os from 'node:os';
import { runValdevraBenchmarks } from '../src/valdevra/benchmarks.ts';

const warmupRuns = 1;
const sampleCount = 5;

for (let run = 0; run < warmupRuns; run++) {
  await runValdevraBenchmarks();
}

const samples = [];
for (let sample = 0; sample < sampleCount; sample++) {
  samples.push(await runValdevraBenchmarks());
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function summarize(values, medianPrecision = 0) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.length > 1
      ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)
      : 0;
  return {
    median: Number(median(values).toFixed(medianPrecision)),
    min: Math.min(...values),
    max: Math.max(...values),
    coefficientOfVariationPercent: Number(
      (mean === 0 ? 0 : (Math.sqrt(variance) / mean) * 100).toFixed(2)
    ),
  };
}

const firstSample = samples[0];
const benchmarks = firstSample.map((benchmark, index) => ({
  id: benchmark.id,
  suite: benchmark.suite,
  iterationsPerSample: benchmark.iterations,
  opsPerSecond: summarize(samples.map((sample) => sample[index].opsPerSec)),
  averageLatencyMicroseconds: summarize(
    samples.map((sample) => sample[index].avgLatencyUs),
    3
  ),
}));
const memory = process.memoryUsage();
const cpus = os.cpus();

console.log(
  JSON.stringify(
    {
      measuredAt: new Date().toISOString(),
      environment: {
        node: process.version,
        platform: process.platform,
        release: os.release(),
        architecture: process.arch,
        cpuModel: cpus[0]?.model ?? null,
        logicalCpus: cpus.length,
      },
      methodology: {
        warmupRuns,
        measuredSamples: sampleCount,
        concurrency: 1,
      },
      memoryMb: {
        rss: Number((memory.rss / (1024 * 1024)).toFixed(2)),
        heapUsed: Number((memory.heapUsed / (1024 * 1024)).toFixed(2)),
      },
      benchmarks,
    },
    null,
    2
  )
);
