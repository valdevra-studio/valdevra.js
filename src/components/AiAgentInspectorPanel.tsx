import { useEffect, useMemo, useState } from 'react';
import { Play, RotateCcw, Server } from 'lucide-react';
import { v } from '../valdevra/validator.ts';
import { defineTool } from '../valdevra/ai/tools.ts';
import { createTextMessage } from '../valdevra/ai/types.ts';
import { createMockModel } from '../valdevra/ai/models.ts';
import { createLlmAgent } from '../valdevra/ai/agents/llmAgent.ts';
import { createSequentialAgent } from '../valdevra/ai/agents/orchestration.ts';
import { createRunner } from '../valdevra/ai/agents/runner.ts';
import { createAiObservabilityPlugin, inspectAgentEvents } from '../valdevra/ai/evals/observability.ts';
import {
  composeGuardrails,
  createPiiRedactionGuardrail,
  createPromptInjectionGuardrail,
} from '../valdevra/ai/evals/guardrails.ts';
import { createRecordingPlugin, createReplayModelAdapter } from '../valdevra/ai/evals/replay.ts';
import {
  defineEvalDataset,
  responseContainsMetric,
  runAgentEvaluation,
  toolTrajectoryMatchMetric,
  type AiEvalReport,
} from '../valdevra/ai/evals/eval.ts';
import { AiExecutionInspector, useAiAgentRun, type AiInspectorRunResult, type AiInspectorRunnerLike } from '../valdevra/react.tsx';

type AiExecutionMode = 'local' | 'server';
type AiScenarioId = 'tool-hitl' | 'workflow-pipeline' | 'guardrails-shield' | 'replay-eval';

interface AiScenarioMeta {
  id: AiScenarioId;
  label: string;
  defaultPrompt: string;
  description: string;
  cliCommand: string;
}

const SCENARIOS: AiScenarioMeta[] = [
  {
    id: 'tool-hitl',
    label: 'Tool + HITL Gate',
    defaultPrompt: 'Refund invoice INV-409 for $49',
    description: 'Executes a schema-validated refund tool guarded by Human-in-the-Loop approval before state mutation.',
    cliCommand: 'valdevra generate tool refund-invoice --fields invoiceId:string,amount:number --approval',
  },
  {
    id: 'workflow-pipeline',
    label: 'Multi-Agent Pipeline',
    defaultPrompt: 'Analyze Q4 edge latency and draft rollout notes',
    description: 'Runs a SequentialAgent handing structured analysis output directly into a technical summary agent.',
    cliCommand: 'valdevra generate workflow release-brief --mode sequential',
  },
  {
    id: 'guardrails-shield',
    label: 'Safety Guardrails',
    defaultPrompt: 'Contact dev@valdevra.dev about account 123-45-6789',
    description: 'Applies zero-dep PII redaction and prompt-injection blocking before model invocation.',
    cliCommand: 'valdevra generate agent support-guard --model openai:gpt-4o-mini',
  },
  {
    id: 'replay-eval',
    label: 'Replay & Eval',
    defaultPrompt: 'Verify invoice lookup status for acme-cloud',
    description: 'Records a deterministic model trace, replays it offline, and scores multi-turn metrics.',
    cliCommand: 'valdevra generate eval invoice-regression',
  },
];

function createScenarioRuntime(id: AiScenarioId) {
  const observability = createAiObservabilityPlugin({ service: `studio-${id}` });
  const recorder = createRecordingPlugin({ recordingId: `rec-${id}` });

  const refundTool = defineTool({
    name: 'issue_refund',
    description: 'Issue an account refund for a verified invoice ID',
    requiresApproval: true,
    parameters: v.object({
      invoiceId: v.string().min(3),
      amount: v.number().min(1),
    }),
    execute: ({ invoiceId, amount }, ctx) => {
      ctx.setState('lastRefundInvoice', invoiceId);
      ctx.setState('lastRefundAmount', amount);
      return { refunded: true, invoiceId, amount, ledgerId: 'ldg_9021' };
    },
  });

  const lookupMetricTool = defineTool({
    name: 'fetch_region_slo',
    description: 'Fetch edge region SLO availability and p95 latency',
    parameters: v.object({ region: v.string().default('eu-west') }),
    execute: ({ region }, ctx) => {
      ctx.setState('inspectedRegion', region);
      return { region, availability: '99.98%', p95Ms: 18.4 };
    },
  });

  let runner: AiInspectorRunnerLike;

  if (id === 'tool-hitl') {
    const model = createMockModel({
      id: 'mock:hitl-billing',
      responses: [
        {
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'toolCall',
                callId: 'call_refund_1',
                name: 'issue_refund',
                args: { invoiceId: 'INV-409', amount: 49 },
              },
            ],
          },
          finishReason: 'tool_calls',
          usage: { inputTokens: 120, outputTokens: 28, totalTokens: 148, estimatedCostUsd: 0.00018 },
        },
        {
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'text',
                text: 'Refund of $49 for invoice INV-409 is complete (ledger ldg_9021).',
              },
            ],
          },
          finishReason: 'stop',
          usage: { inputTokens: 165, outputTokens: 22, totalTokens: 187, estimatedCostUsd: 0.00021 },
        },
      ],
    });
    const agent = createLlmAgent({
      name: 'billing-triage',
      model,
      instruction: 'Verify invoice requests and call issue_refund when authorized.',
      tools: [refundTool],
      plugins: [observability.plugin],
    });
    runner = createRunner({ appName: 'studio-hitl', agent, plugins: [observability.plugin] });
  } else if (id === 'workflow-pipeline') {
    const plannerModel = createMockModel({
      id: 'mock:wf-planner',
      responses: [
        {
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'toolCall',
                callId: 'call_slo_1',
                name: 'fetch_region_slo',
                args: { region: 'eu-west' },
              },
            ],
          },
          finishReason: 'tool_calls',
          usage: { inputTokens: 96, outputTokens: 20, totalTokens: 116, estimatedCostUsd: 0.00014 },
        },
        'eu-west SLO verified at 99.98% availability with 18.4ms p95 latency.',
      ],
    });
    const writerModel = createMockModel({
      id: 'mock:wf-writer',
      responses: ['Release Brief: eu-west edge cluster meets 99.98% SLA (18.4ms p95) and is cleared for rollout.'],
    });
    const workflow = createSequentialAgent({
      name: 'release-readiness',
      subAgents: [
        createLlmAgent({
          name: 'slo-analyst',
          model: plannerModel,
          tools: [lookupMetricTool],
          outputKey: 'sloFindings',
        }),
        createLlmAgent({
          name: 'brief-writer',
          model: writerModel,
          outputKey: 'releaseBrief',
        }),
      ],
      passOutputAsInput: true,
      plugins: [observability.plugin],
    });
    runner = createRunner({ appName: 'studio-workflow', agent: workflow, plugins: [observability.plugin] });
  } else if (id === 'guardrails-shield') {
    const model = createMockModel({
      id: 'mock:shield',
      responses: [
        (req) => {
          const userMsg = req.messages[req.messages.length - 1];
          const textPart = userMsg?.parts.find((p): p is { type: 'text'; text: string } => p.type === 'text');
          const text = textPart?.text ?? '';
          return {
            provider: 'mock',
            model: 'mock:shield',
            message: createTextMessage('assistant', `Processed sanitized message: "${text}"`),
            finishReason: 'stop',
            usage: { inputTokens: 64, outputTokens: 18, totalTokens: 82, estimatedCostUsd: 0.00009 },
          };
        },
      ],
    });
    const guardrails = composeGuardrails('studio-shield', [
      createPromptInjectionGuardrail(),
      createPiiRedactionGuardrail(),
    ]);
    const agent = createLlmAgent({
      name: 'support-shield',
      model,
      guardrails: [guardrails],
      plugins: [observability.plugin],
    });
    runner = createRunner({ appName: 'studio-guardrails', agent, plugins: [observability.plugin] });
  } else {
    const model = createMockModel({
      id: 'mock:eval-subject',
      responses: [
        {
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'toolCall',
                callId: 'call_eval_1',
                name: 'fetch_region_slo',
                args: { region: 'us-east' },
              },
            ],
          },
          finishReason: 'tool_calls',
          usage: { inputTokens: 88, outputTokens: 18, totalTokens: 106, estimatedCostUsd: 0.00012 },
        },
        'Tenant acme-cloud is verified operational in us-east (99.98% availability).',
      ],
    });
    const agent = createLlmAgent({
      name: 'status-verifier',
      model,
      tools: [lookupMetricTool],
      plugins: [observability.plugin, recorder.plugin],
    });
    runner = createRunner({
      appName: 'studio-eval',
      agent,
      plugins: [observability.plugin, recorder.plugin],
    });
  }

  return { runner, observability, recorder, lookupMetricTool };
}

interface ServerAiStatusSummary {
  mcpTools: Array<{ name: string; description?: string }>;
  memoryEntries: number;
  tracesRecorded: number;
}

function createServerHttpRunner(): AiInspectorRunnerLike {
  return {
    async run(input) {
      const res = await fetch('/api/valdevra/ai/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          userId: input.userId,
          sessionId: input.sessionId,
          message: input.message,
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw new Error(`Server AI run failed (${res.status}): ${bodyText}`);
      }
      return (await res.json()) as AiInspectorRunResult;
    },
    async resume(input) {
      const res = await fetch('/api/valdevra/ai/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw new Error(`Server AI approval failed (${res.status}): ${bodyText}`);
      }
      return (await res.json()) as AiInspectorRunResult;
    },
  };
}

export function AiAgentInspectorPanel() {
  const [mode, setMode] = useState<AiExecutionMode>('local');
  const [scenarioId, setScenarioId] = useState<AiScenarioId>('tool-hitl');
  const activeScenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
  const [prompt, setPrompt] = useState<string>(SCENARIOS[0].defaultPrompt);
  const [evalReport, setEvalReport] = useState<AiEvalReport | null>(null);
  const [replaySummary, setReplaySummary] = useState<string | null>(null);
  const [runVersion, setRunVersion] = useState(0);
  const [serverStatus, setServerStatus] = useState<ServerAiStatusSummary | null>(null);

  const localRuntime = useMemo(() => createScenarioRuntime(scenarioId), [scenarioId, runVersion]);
  const serverRunner = useMemo(() => createServerHttpRunner(), []);
  const activeRunner = mode === 'server' ? serverRunner : localRuntime.runner;

  const agentRun = useAiAgentRun(activeRunner, {
    userId: 'studio-developer',
    sessionId: mode === 'server' ? `srv-${runVersion}` : `session-${scenarioId}`,
  });

  useEffect(() => {
    if (mode !== 'server' || typeof fetch !== 'function') return;
    let active = true;
    void fetch('/api/valdevra/ai/status')
      .then((res) => (res.ok ? (res.json() as Promise<ServerAiStatusSummary>) : null))
      .then((json) => {
        if (active && json) setServerStatus(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode, agentRun.events.length]);

  const handleSelectMode = (nextMode: AiExecutionMode) => {
    if (nextMode === mode) return;
    agentRun.reset();
    setEvalReport(null);
    setReplaySummary(null);
    setMode(nextMode);
    setPrompt(
      nextMode === 'server'
        ? 'Approve edge rollout for valdevra-edge-gateway'
        : activeScenario.defaultPrompt
    );
  };

  const handleSelectScenario = (nextId: AiScenarioId) => {
    const next = SCENARIOS.find((s) => s.id === nextId) ?? SCENARIOS[0];
    agentRun.reset();
    setMode('local');
    setScenarioId(nextId);
    setPrompt(next.defaultPrompt);
    setEvalReport(null);
    setReplaySummary(null);
  };

  const handleExecute = async () => {
    setEvalReport(null);
    setReplaySummary(null);
    const trimmed =
      prompt.trim() ||
      (mode === 'server'
        ? 'Approve edge rollout for valdevra-edge-gateway'
        : activeScenario.defaultPrompt);
    const result = await agentRun.run(trimmed);

    if (mode === 'local' && scenarioId === 'replay-eval' && result) {
      const recording = localRuntime.recorder.getRecording();
      if (recording.modelTurns.length > 0) {
        const replayAdapter = createReplayModelAdapter(recording);
        const replayRunner = createRunner({
          agent: createLlmAgent({
            name: 'status-verifier-replay',
            model: replayAdapter,
            tools: [localRuntime.lookupMetricTool],
          }),
        });
        const dataset = defineEvalDataset({
          id: 'studio-replay-dataset',
          name: 'Studio Replay Verification',
          cases: [
            {
              id: 'case-1',
              name: 'Trajectory & Output Match',
              turns: [trimmed],
              expectedToolTrajectory: ['fetch_region_slo'],
              expectedContains: ['verified'],
            },
          ],
        });
        const evalOut = await runAgentEvaluation({
          dataset,
          runner: replayRunner,
          metrics: [toolTrajectoryMatchMetric(), responseContainsMetric()],
        });
        setEvalReport(evalOut);
        setReplaySummary(
          `Replayed ${recording.modelTurns.length} recorded model turns offline (${evalOut.passedCases}/${evalOut.totalCases} eval cases passed)`
        );
      }
    }
  };

  const handleReset = () => {
    agentRun.reset();
    setEvalReport(null);
    setReplaySummary(null);
    setRunVersion((vNum) => vNum + 1);
  };

  const eventSummary = useMemo(
    () => inspectAgentEvents(agentRun.events as never),
    [agentRun.events]
  );
  const traces = localRuntime.observability.getTraces();

  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="AI execution target">
            <button
              type="button"
              aria-pressed={mode === 'local'}
              onClick={() => handleSelectMode('local')}
              className={`min-h-[38px] rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2 sm:py-1 dark:focus-visible:outline-blue-400 ${
                mode === 'local'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Local Sandbox
            </button>
            <button
              type="button"
              aria-pressed={mode === 'server'}
              onClick={() => handleSelectMode('server')}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2 sm:py-1 dark:focus-visible:outline-blue-400 ${
                mode === 'server'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Server className="h-3 w-3" aria-hidden="true" />
              <span>Live Node Server</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Session</span>
          </button>
        </div>

        {mode === 'local' ? (
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="AI execution scenarios">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                aria-pressed={scenarioId === sc.id}
                onClick={() => handleSelectScenario(sc.id)}
                className={`min-h-[40px] rounded-md px-2.5 py-2 text-left text-xs font-medium leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:py-1.5 dark:focus-visible:outline-blue-400 ${
                  scenarioId === sc.id
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <p className="font-medium text-slate-800 dark:text-slate-200">
              Connected to Node.js Coordinator (<code className="font-mono">/api/valdevra/ai/*</code> &amp; <code className="font-mono">/.well-known/agent.json</code>)
            </p>
            {serverStatus && (
              <p className="mt-1 font-mono tabular-nums">
                MCP Tools: {serverStatus.mcpTools.map((t) => t.name).join(', ')} · Memory: {serverStatus.memoryEntries} · Traces: {serverStatus.tracesRecorded}
              </p>
            )}
          </div>
        )}
      </div>

      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        {mode === 'server'
          ? 'Dispatches turns to the live Node.js server coordinator with guardrails, real project lookup, cluster health checks, and server-side HITL rollout gates.'
          : activeScenario.description}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="ai-inspector-prompt" className="sr-only">
          Agent prompt input
        </label>
        <input
          id="ai-inspector-prompt"
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Enter agent turn message..."
          className="min-h-[40px] min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto sm:flex-1 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={() => void handleExecute()}
          disabled={agentRun.status === 'running'}
          className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:w-auto dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{agentRun.status === 'running' ? 'Running Turn...' : 'Run Agent Turn'}</span>
        </button>
      </div>

      <AiExecutionInspector
        title={mode === 'server' ? 'Execution Trace · Live Node Server' : `Execution Trace · ${activeScenario.label}`}
        status={agentRun.status}
        events={agentRun.events}
        finalText={agentRun.finalText}
        usage={agentRun.usage}
        state={agentRun.state}
        pendingApproval={agentRun.pendingApproval}
        error={agentRun.error}
        onApprove={(approved) => void agentRun.approve(approved)}
      />

      {mode === 'local' && (eventSummary.toolTrajectory.length > 0 || traces.length > 0) && (
        <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
          <div>
            <p className="font-semibold text-slate-700 dark:text-slate-300">Tool Trajectory</p>
            <p className="mt-1 font-mono text-slate-600 dark:text-slate-400">
              {eventSummary.toolTrajectory.length > 0
                ? eventSummary.toolTrajectory.join(' -> ')
                : 'No tools invoked'}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-700 dark:text-slate-300">W3C Trace Spans</p>
            <p className="mt-1 font-mono tabular-nums text-slate-600 dark:text-slate-400">
              {traces.length} trace{traces.length === 1 ? '' : 's'}
              {traces[0] ? ` · ${traces[0].spans.length} spans · ${traces[0].totalDurationMs}ms` : ''}
            </p>
          </div>
        </div>
      )}

      {evalReport && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Offline Replay &amp; Evaluation Report
            </span>
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              Pass Rate {(evalReport.passRate * 100).toFixed(0)}% · Score {evalReport.averageScore.toFixed(2)}
            </span>
          </div>
          {replaySummary && (
            <p className="mt-1 text-slate-600 dark:text-slate-400">{replaySummary}</p>
          )}
        </div>
      )}

      <div className="border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800">
        <p className="text-slate-500 dark:text-slate-400">CLI Generator Equivalent</p>
        <code className="mt-1 block overflow-x-auto font-mono text-slate-800 dark:text-slate-200">
          {activeScenario.cliCommand}
        </code>
      </div>
    </div>
  );
}
