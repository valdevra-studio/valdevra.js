import { UNSAFE_KEYS as UNSAFE_EVAL_KEYS } from '../../htmlInternals.ts';
import { own, setOwn } from '../../runtimeInternals.ts';
import { extractEventText, type AiEvent } from '../events.ts';
import type { AiModelAdapter } from '../models.ts';
import { emptyAiUsage, mergeAiUsage, type AiMessage, type AiUsage } from '../types.ts';

function sanitizeUnitThreshold(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function sanitizeJudgeJson(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): unknown {
  if (depth > 16) {
    throw new RangeError('Judge JSON exceeds maximum nesting depth');
  }
  if (value === null || typeof value !== 'object') return value;
  const obj = value as object;
  if (seen.has(obj)) {
    throw new RangeError('Circular reference detected in judge JSON');
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeJudgeJson(item, depth + 1, seen));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_EVAL_KEYS.has(k)) continue;
      setOwn(out, k, sanitizeJudgeJson(v, depth + 1, seen));
    }
    return out;
  } finally {
    seen.delete(obj);
  }
}

function safeCompareStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? 'undefined';
  } catch {
    const ancestors = new Set<object>();
    const normalize = (node: unknown, depth: number): unknown => {
      if (typeof node === 'bigint') return `${node.toString()}n`;
      if (node === null || typeof node !== 'object' || depth >= 64) return node;
      if (ancestors.has(node)) return '[Circular]';
      ancestors.add(node);
      try {
        if (Array.isArray(node)) {
          return node.map((item) => normalize(item, depth + 1));
        }
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (UNSAFE_EVAL_KEYS.has(k)) continue;
          setOwn(out, k, normalize(v, depth + 1));
        }
        return out;
      } finally {
        ancestors.delete(node);
      }
    };
    try {
      return JSON.stringify(normalize(value, 0)) ?? 'undefined';
    } catch {
      return '[Unserializable]';
    }
  }
}

export type TrajectoryMatchMode = 'exact' | 'in_order' | 'subset';

export interface AiEvalCase {
  id: string;
  name?: string;
  turns: string[];
  expectedFinalText?: string;
  expectedContains?: string[];
  forbiddenTerms?: string[];
  expectedRegex?: string | RegExp;
  expectedToolTrajectory?: string[];
  trajectoryMode?: TrajectoryMatchMode;
  expectedState?: Record<string, unknown>;
  referenceContext?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export interface AiEvalDataset {
  id: string;
  name: string;
  description?: string;
  cases: AiEvalCase[];
}

export interface AiEvalRunnerLike {
  run(input: {
    userId: string;
    sessionId?: string;
    message: AiMessage | string;
  }): Promise<{
    finalText: string;
    events: AiEvent[];
    usage: AiUsage;
    state: Record<string, unknown>;
  }>;
}

export interface AiEvalExecutionTrace {
  readonly evalCase: AiEvalCase;
  readonly sessionId: string;
  readonly turnOutputs: string[];
  readonly finalText: string;
  readonly observedTools: string[];
  readonly finalState: Record<string, unknown>;
  readonly events: AiEvent[];
  readonly usage: AiUsage;
  readonly latencyMs: number;
}

export interface AiEvalMetricScore {
  readonly metric: string;
  readonly score: number;
  readonly passed: boolean;
  readonly reason: string;
}

export interface AiEvalMetric {
  readonly id: string;
  evaluate(trace: AiEvalExecutionTrace): Promise<AiEvalMetricScore> | AiEvalMetricScore;
}

export interface AiEvalCaseResult {
  readonly caseId: string;
  readonly name: string;
  readonly passed: boolean;
  readonly averageScore: number;
  readonly turnOutputs: string[];
  readonly finalText: string;
  readonly observedTools: string[];
  readonly latencyMs: number;
  readonly usage: AiUsage;
  readonly scores: AiEvalMetricScore[];
  readonly error?: string;
}

export interface AiEvalReport {
  readonly datasetId: string;
  readonly datasetName: string;
  readonly evaluatedAt: string;
  readonly totalCases: number;
  readonly passedCases: number;
  readonly failedCases: number;
  readonly passRate: number;
  readonly averageScore: number;
  readonly totalLatencyMs: number;
  readonly totalUsage: AiUsage;
  readonly metricAverages: Record<string, number>;
  readonly caseResults: AiEvalCaseResult[];
}

export function defineEvalDataset(dataset: AiEvalDataset): AiEvalDataset {
  return {
    ...dataset,
    cases: dataset.cases.map((c) => ({ ...c, turns: [...c.turns] })),
  };
}

export function extractObservedToolTrajectory(events: readonly AiEvent[]): string[] {
  const tools: string[] = [];
  for (const ev of events) {
    if (ev.kind === 'tool_result' && Array.isArray(ev.content?.parts)) {
      for (const part of ev.content.parts) {
        if (part && typeof part === 'object' && part.type === 'toolResult' && typeof part.name === 'string') {
          tools.push(part.name);
        }
      }
    }
  }
  return tools;
}

export function evaluateTrajectory(
  expected: readonly string[],
  observed: readonly string[],
  mode: TrajectoryMatchMode = 'in_order'
): { score: number; matched: number; reason: string } {
  if (expected.length === 0) {
    return {
      score: observed.length === 0 ? 1 : 0.8,
      matched: 0,
      reason: observed.length === 0 ? 'No tools expected or called' : 'No tools expected, extra tools called',
    };
  }

  if (mode === 'exact') {
    const isExact =
      expected.length === observed.length &&
      expected.every((name, i) => name === observed[i]);
    let prefixMatches = 0;
    const minLen = Math.min(expected.length, observed.length);
    for (let i = 0; i < minLen; i++) {
      if (expected[i] === observed[i]) prefixMatches += 1;
    }
    const maxLen = Math.max(expected.length, observed.length);
    const score = isExact ? 1 : Number((prefixMatches / maxLen).toFixed(4));
    return {
      score,
      matched: prefixMatches,
      reason: isExact
        ? 'Exact tool trajectory match'
        : `Expected [${expected.join(' -> ')}], observed [${observed.join(' -> ')}]`,
    };
  }

  if (mode === 'in_order') {
    let ei = 0;
    for (const tool of observed) {
      if (ei < expected.length && tool === expected[ei]) {
        ei += 1;
      }
    }
    const score = Number((ei / expected.length).toFixed(4));
    return {
      score,
      matched: ei,
      reason:
        ei === expected.length
          ? 'All expected tools invoked in order'
          : `Matched ${ei}/${expected.length} tools in order`,
    };
  }

  // subset
  const obsSet = new Set(observed);
  let hits = 0;
  for (const name of expected) {
    if (obsSet.has(name)) hits += 1;
  }
  const score = Number((hits / expected.length).toFixed(4));
  return {
    score,
    matched: hits,
    reason: `Matched ${hits}/${expected.length} expected tools`,
  };
}

export function toolTrajectoryMatchMetric(
  options: { defaultMode?: TrajectoryMatchMode; threshold?: number } = {}
): AiEvalMetric {
  const defaultMode = options.defaultMode ?? 'in_order';
  const threshold = sanitizeUnitThreshold(options.threshold, 1);
  return {
    id: 'tool_trajectory',
    evaluate(trace) {
      const expected = trace.evalCase.expectedToolTrajectory;
      if (!expected) {
        return {
          metric: 'tool_trajectory',
          score: 1,
          passed: true,
          reason: 'No expectedToolTrajectory specified',
        };
      }
      const mode = trace.evalCase.trajectoryMode ?? defaultMode;
      const res = evaluateTrajectory(expected, trace.observedTools, mode);
      return {
        metric: 'tool_trajectory',
        score: res.score,
        passed: res.score >= threshold,
        reason: res.reason,
      };
    },
  };
}

export function responseContainsMetric(options: { caseSensitive?: boolean } = {}): AiEvalMetric {
  const caseSensitive = options.caseSensitive ?? false;
  return {
    id: 'response_contains',
    evaluate(trace) {
      const expected = trace.evalCase.expectedContains;
      if (!expected || expected.length === 0) {
        return {
          metric: 'response_contains',
          score: 1,
          passed: true,
          reason: 'No expectedContains terms specified',
        };
      }
      const haystack = caseSensitive ? trace.finalText : trace.finalText.toLowerCase();
      let matched = 0;
      const missing: string[] = [];
      for (const term of expected) {
        const needle = caseSensitive ? term : term.toLowerCase();
        if (haystack.includes(needle)) {
          matched += 1;
        } else {
          missing.push(term);
        }
      }
      const score = Number((matched / expected.length).toFixed(4));
      return {
        metric: 'response_contains',
        score,
        passed: missing.length === 0,
        reason:
          missing.length === 0
            ? 'All required terms present'
            : `Missing terms: ${missing.join(', ')}`,
      };
    },
  };
}

export function tokenSimilarityMetric(options: { threshold?: number } = {}): AiEvalMetric {
  const threshold = sanitizeUnitThreshold(options.threshold, 0.5);
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

  return {
    id: 'token_similarity',
    evaluate(trace) {
      const ref = trace.evalCase.expectedFinalText;
      if (!ref) {
        return {
          metric: 'token_similarity',
          score: 1,
          passed: true,
          reason: 'No expectedFinalText specified',
        };
      }
      const refTokens = new Set(tokenize(ref));
      const obsTokens = new Set(tokenize(trace.finalText));
      if (refTokens.size === 0 && obsTokens.size === 0) {
        return { metric: 'token_similarity', score: 1, passed: true, reason: 'Both empty' };
      }
      let overlap = 0;
      for (const tok of refTokens) {
        if (obsTokens.has(tok)) overlap += 1;
      }
      const precision = obsTokens.size > 0 ? overlap / obsTokens.size : 0;
      const recall = refTokens.size > 0 ? overlap / refTokens.size : 0;
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
      const score = Number(f1.toFixed(4));
      return {
        metric: 'token_similarity',
        score,
        passed: score >= threshold,
        reason: `Token F1=${score} (threshold ${threshold})`,
      };
    },
  };
}

export function stateAssertionMetric(): AiEvalMetric {
  return {
    id: 'state_assertion',
    evaluate(trace) {
      const expected = trace.evalCase.expectedState;
      if (!expected) {
        return {
          metric: 'state_assertion',
          score: 1,
          passed: true,
          reason: 'No expectedState assertions specified',
        };
      }
      const keys = Object.keys(expected);
      if (keys.length === 0) {
        return { metric: 'state_assertion', score: 1, passed: true, reason: 'Empty expectedState' };
      }
      let matched = 0;
      const mismatches: string[] = [];
      for (const key of keys) {
        if (UNSAFE_EVAL_KEYS.has(key)) {
          mismatches.push(key);
          continue;
        }
        const hasOwnFinal = own.call(trace.finalState, key);
        const actualVal = hasOwnFinal ? trace.finalState[key] : undefined;
        const expectedVal = expected[key];
        if (
          (hasOwnFinal || expectedVal === undefined) &&
          safeCompareStringify(actualVal) === safeCompareStringify(expectedVal)
        ) {
          matched += 1;
        } else {
          mismatches.push(key);
        }
      }
      const score = Number((matched / keys.length).toFixed(4));
      return {
        metric: 'state_assertion',
        score,
        passed: mismatches.length === 0,
        reason:
          mismatches.length === 0
            ? 'All state assertions matched'
            : `State mismatch on keys: ${mismatches.join(', ')}`,
      };
    },
  };
}

export function createLlmJudgeMetric(options: {
  id?: string;
  model: AiModelAdapter;
  rubric: string;
  threshold?: number;
}): AiEvalMetric {
  const metricId = options.id ?? 'llm_judge';
  const threshold = sanitizeUnitThreshold(options.threshold, 0.7);

  return {
    id: metricId,
    async evaluate(trace) {
      const prompt = [
        `Rubric:\n${options.rubric}`,
        trace.evalCase.expectedFinalText
          ? `Expected reference answer:\n${trace.evalCase.expectedFinalText}`
          : '',
        trace.evalCase.referenceContext
          ? `Grounding context:\n${trace.evalCase.referenceContext}`
          : '',
        `User turns:\n${trace.evalCase.turns.join('\n')}`,
        `Observed agent answer:\n${trace.finalText}`,
        `Return strict JSON only: {"score": <number between 0 and 1>, "reason": "<short justification>"}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const res = await options.model.generate({
        model: options.model.id,
        systemInstruction:
          'You are an objective AI agent evaluation judge. Respond with valid JSON containing numeric score (0..1) and reason.',
        messages: [{ role: 'user', parts: [{ type: 'text', text: prompt }] }],
        config: { temperature: 0 },
      });

      const rawText = extractEventText({
        id: 'judge',
        invocationId: 'judge',
        author: 'judge',
        kind: 'model_response',
        timestamp: '',
        content: res.message,
        actions: {},
      });

      let score = 0;
      let reason = rawText;
      try {
        const cleaned = rawText.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        const parsed = sanitizeJudgeJson(JSON.parse(cleaned));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const obj = parsed as { score?: unknown; reason?: unknown };
          if (typeof obj.score === 'number' && Number.isFinite(obj.score)) {
            score = Math.min(1, Math.max(0, Number(obj.score.toFixed(4))));
          }
          if (typeof obj.reason === 'string') {
            reason = obj.reason;
          }
        } else {
          reason = `Judge returned non-object JSON output: ${rawText.slice(0, 120)}`;
        }
      } catch {
        reason = `Judge returned non-JSON output: ${rawText.slice(0, 120)}`;
      }

      return {
        metric: metricId,
        score,
        passed: score >= threshold,
        reason,
      };
    },
  };
}

export async function runAgentEvaluation(options: {
  dataset: AiEvalDataset;
  runner: AiEvalRunnerLike;
  metrics?: AiEvalMetric[];
  userId?: string;
}): Promise<AiEvalReport> {
  const evalStart = performance.now();
  const userId = options.userId ?? 'eval_runner';
  const metrics = options.metrics ?? [
    toolTrajectoryMatchMetric(),
    responseContainsMetric(),
    tokenSimilarityMetric(),
    stateAssertionMetric(),
  ];

  const caseResults: AiEvalCaseResult[] = [];
  let totalUsage = emptyAiUsage();
  const metricTotals = new Map<string, { sum: number; count: number }>();

  for (const evalCase of options.dataset.cases) {
    const caseStart = performance.now();
    const sessionId = `eval_${options.dataset.id}_${evalCase.id}_${globalThis.crypto.randomUUID().slice(0, 8)}`;
    const turnOutputs: string[] = [];
    const allEvents: AiEvent[] = [];
    let caseUsage = emptyAiUsage();
    let finalText = '';
    let finalState: Record<string, unknown> = {};

    try {
      for (const turnPrompt of evalCase.turns) {
        const res = await options.runner.run({
          userId,
          sessionId,
          message: turnPrompt,
        });
        turnOutputs.push(res.finalText);
        finalText = res.finalText;
        finalState = res.state;
        for (const ev of res.events) {
          allEvents.push(ev);
        }
        caseUsage = mergeAiUsage(caseUsage, res.usage);
      }

      const observedTools = extractObservedToolTrajectory(allEvents);
      const latencyMs = Number((performance.now() - caseStart).toFixed(2));
      const trace: AiEvalExecutionTrace = {
        evalCase,
        sessionId,
        turnOutputs,
        finalText,
        observedTools,
        finalState,
        events: allEvents,
        usage: caseUsage,
        latencyMs,
      };

      const scores: AiEvalMetricScore[] = [];
      for (const m of metrics) {
        const sc = await m.evaluate(trace);
        const safeScore = Number.isFinite(sc.score) ? sc.score : 0;
        const normalized = safeScore === sc.score ? sc : { ...sc, score: safeScore };
        scores.push(normalized);
        if (!UNSAFE_EVAL_KEYS.has(normalized.metric)) {
          const bucket = metricTotals.get(normalized.metric) ?? { sum: 0, count: 0 };
          bucket.sum += normalized.score;
          bucket.count += 1;
          metricTotals.set(normalized.metric, bucket);
        }
      }

      const avgCaseScore =
        scores.length > 0
          ? Number((scores.reduce((acc, s) => acc + s.score, 0) / scores.length).toFixed(4))
          : 1;
      const casePassed = scores.every((s) => s.passed);

      totalUsage = mergeAiUsage(totalUsage, caseUsage);
      caseResults.push({
        caseId: evalCase.id,
        name: evalCase.name ?? evalCase.id,
        passed: casePassed,
        averageScore: avgCaseScore,
        turnOutputs,
        finalText,
        observedTools,
        latencyMs,
        usage: caseUsage,
        scores,
      });
    } catch (err) {
      totalUsage = mergeAiUsage(totalUsage, caseUsage);
      caseResults.push({
        caseId: evalCase.id,
        name: evalCase.name ?? evalCase.id,
        passed: false,
        averageScore: 0,
        turnOutputs,
        finalText,
        observedTools: extractObservedToolTrajectory(allEvents),
        latencyMs: Number((performance.now() - caseStart).toFixed(2)),
        usage: caseUsage,
        scores: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const totalCases = caseResults.length;
  const passedCases = caseResults.filter((c) => c.passed).length;
  const failedCases = totalCases - passedCases;
  const passRate = totalCases > 0 ? Number((passedCases / totalCases).toFixed(4)) : 1;
  const averageScore =
    totalCases > 0
      ? Number(
          (caseResults.reduce((acc, c) => acc + c.averageScore, 0) / totalCases).toFixed(4)
        )
      : 1;

  const metricAverages: Record<string, number> = {};
  for (const [metric, bucket] of metricTotals.entries()) {
    if (UNSAFE_EVAL_KEYS.has(metric)) continue;
    setOwn(metricAverages, metric, Number((bucket.sum / Math.max(1, bucket.count)).toFixed(4)));
  }

  return {
    datasetId: options.dataset.id,
    datasetName: options.dataset.name,
    evaluatedAt: new Date().toISOString(),
    totalCases,
    passedCases,
    failedCases,
    passRate,
    averageScore,
    totalLatencyMs: Number((performance.now() - evalStart).toFixed(2)),
    totalUsage,
    metricAverages,
    caseResults,
  };
}
