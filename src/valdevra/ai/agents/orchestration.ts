import { isPlainObject, setOwn } from '../../runtimeInternals.ts';
import { BaseAgent, type AiAgent, type AiAgentPlugin, type AiGuardrail } from '../agents.ts';
import { toCallbackContext, type AiCallbackContext, type AiInvocationContext } from '../context.ts';
import { createAiEvent, extractEventText, type AiEvent } from '../events.ts';
import { ValdevraAiError, createTextMessage, extractTextFromParts, type AiMessage } from '../types.ts';

function deriveNextInputFromEvents(
  events: readonly AiEvent[],
  fallbackInput?: AiMessage
): AiMessage | undefined {
  if (!Array.isArray(events)) return fallbackInput;
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (!ev || typeof ev !== 'object' || ev.partial || ev.kind === 'model_delta') continue;
    if (ev.kind === 'model_response' && ev.content) {
      const txt = extractEventText(ev);
      if (txt) {
        return createTextMessage('user', txt, { author: ev.author });
      }
      return ev.content;
    }
  }
  return fallbackInput;
}

function deduplicateAgentsByName(agents: readonly AiAgent[]): AiAgent[] {
  if (!Array.isArray(agents)) return [];
  const seen = new Set<string>();
  const out: AiAgent[] = [];
  for (const agent of agents) {
    if (!agent || typeof agent !== 'object' || typeof agent.name !== 'string') continue;
    if (!seen.has(agent.name)) {
      seen.add(agent.name);
      out.push(agent);
    }
  }
  return out;
}

function mergeSignal(
  parent: AbortSignal,
  controller: AbortController
): () => void {
  if (parent.aborted) {
    controller.abort(parent.reason);
    return () => {};
  }
  const onAbort = () => controller.abort(parent.reason);
  parent.addEventListener('abort', onAbort, { once: true });
  return () => parent.removeEventListener('abort', onAbort);
}

function sanitizePositiveInt(
  value: number | undefined,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(value)));
}

// ============================================================================
// 1. SequentialAgent
// ============================================================================

export interface AiSequentialAgentOptions {
  name: string;
  description?: string;
  subAgents: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  passOutputAsInput?: boolean;
  stopOnEscalate?: boolean;
  transformInput?: (
    ctx: AiCallbackContext,
    previousEvents: readonly AiEvent[],
    stepIndex: number
  ) => Promise<AiMessage | undefined> | AiMessage | undefined;
}

export class SequentialAgent extends BaseAgent {
  private readonly options: AiSequentialAgentOptions;

  constructor(options: AiSequentialAgentOptions) {
    if (!isPlainObject(options)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'SequentialAgent options must be a plain object');
    }
    const safeOpts = options as unknown as AiSequentialAgentOptions;
    if (!Array.isArray(safeOpts.subAgents) || safeOpts.subAgents.length === 0) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `SequentialAgent "${safeOpts.name}" requires at least one subAgent`
      );
    }
    super({
      name: safeOpts.name,
      description: safeOpts.description,
      subAgents: safeOpts.subAgents,
      plugins: Array.isArray(safeOpts.plugins) ? safeOpts.plugins : undefined,
      guardrails: Array.isArray(safeOpts.guardrails) ? safeOpts.guardrails : undefined,
    });
    this.options = safeOpts;
  }

  protected async *runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent> {
    const passOutput = this.options.passOutputAsInput ?? true;
    const stopOnEscalate = this.options.stopOnEscalate ?? true;
    let currentInput = input;
    let prevStepEvents: AiEvent[] = [];

    for (let i = 0; i < this.subAgents.length; i++) {
      if (ctx.signal.aborted) {
        throw new ValdevraAiError('CANCELLED', `SequentialAgent "${this.name}" cancelled`);
      }

      const sub = this.subAgents[i];
      if (i > 0 && this.options.transformInput) {
        currentInput = await this.options.transformInput(toCallbackContext(ctx), prevStepEvents, i);
      } else if (i > 0 && passOutput) {
        currentInput = deriveNextInputFromEvents(prevStepEvents, currentInput);
      }

      const childCtx = ctx.spawnChild(sub.name);
      const stepEvents: AiEvent[] = [];
      let escalated = false;
      let pausedForApproval = false;

      for await (const ev of sub.runAsync(childCtx, currentInput)) {
        if (!ev || typeof ev !== 'object') continue;
        stepEvents.push(ev);
        if (ev.actions?.escalate) escalated = true;
        if (ev.kind === 'approval_required') pausedForApproval = true;
        yield ev;
      }

      prevStepEvents = stepEvents;
      if (pausedForApproval) return;
      if (escalated && stopOnEscalate) return;
    }
  }
}

export function createSequentialAgent(options: AiSequentialAgentOptions): SequentialAgent {
  return new SequentialAgent(options);
}

export const sequentialAgent = createSequentialAgent;

// ============================================================================
// 2. ParallelAgent
// ============================================================================

export interface AiParallelAgentOptions {
  name: string;
  description?: string;
  subAgents: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  concurrency?: number;
  failFast?: boolean;
  outputKey?: string;
}

export class ParallelAgent extends BaseAgent {
  private readonly options: AiParallelAgentOptions;

  constructor(options: AiParallelAgentOptions) {
    if (!isPlainObject(options)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'ParallelAgent options must be a plain object');
    }
    const safeOpts = options as unknown as AiParallelAgentOptions;
    if (!Array.isArray(safeOpts.subAgents) || safeOpts.subAgents.length === 0) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `ParallelAgent "${safeOpts.name}" requires at least one subAgent`
      );
    }
    super({
      name: safeOpts.name,
      description: safeOpts.description,
      subAgents: safeOpts.subAgents,
      plugins: Array.isArray(safeOpts.plugins) ? safeOpts.plugins : undefined,
      guardrails: Array.isArray(safeOpts.guardrails) ? safeOpts.guardrails : undefined,
    });
    this.options = safeOpts;
  }

  protected async *runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent> {
    const limit = sanitizePositiveInt(
      this.options.concurrency,
      this.subAgents.length,
      this.subAgents.length
    );
    const failFast = this.options.failFast ?? true;
    const abortCtrl = new AbortController();
    const detachParent = mergeSignal(ctx.signal, abortCtrl);

    const queue: AiEvent[] = [];
    let notify: (() => void) | null = null;
    let firstError: unknown = null;
    let activeWorkers = 0;
    let nextIdx = 0;
    let doneCount = 0;
    const branchTexts: Record<string, string> = {};

    const wake = () => {
      const fn = notify;
      notify = null;
      fn?.();
    };

    const runBranch = async (sub: AiAgent, index: number) => {
      const branchName = `${ctx.branch ? `${ctx.branch}.` : ''}${this.name}.branch_${index}_${sub.name}`;
      const childBase = ctx.spawnChild(sub.name, { branch: branchName });
      const childCtx: AiInvocationContext = {
        ...childBase,
        signal: abortCtrl.signal,
      };
      const events: AiEvent[] = [];

      try {
        for await (const ev of sub.runAsync(childCtx, input)) {
          events.push(ev);
          queue.push(ev);
          wake();
        }
        const finalMsg = deriveNextInputFromEvents(events);
        const text = finalMsg ? extractTextFromParts(finalMsg.parts) : '';
        setOwn(branchTexts, sub.name, text);
      } catch (err) {
        if (firstError === null) {
          firstError = err;
          if (failFast) {
            abortCtrl.abort(err);
          }
        }
      } finally {
        doneCount += 1;
        activeWorkers -= 1;
        pump();
        wake();
      }
    };

    const pump = () => {
      while (activeWorkers < limit && nextIdx < this.subAgents.length && !(failFast && firstError !== null)) {
        const idx = nextIdx++;
        const sub = this.subAgents[idx];
        activeWorkers += 1;
        void runBranch(sub, idx);
      }
    };

    try {
      pump();

      while (doneCount < this.subAgents.length || queue.length > 0) {
        if (queue.length > 0) {
          yield queue.shift()!;
          continue;
        }
        if (failFast && firstError !== null && activeWorkers === 0) {
          break;
        }
        await new Promise<void>((resolve) => {
          notify = resolve;
        });
      }

      if (firstError !== null) {
        throw firstError;
      }

      if (this.options.outputKey) {
        ctx.state.set(this.options.outputKey, branchTexts);
        const delta = ctx.state.getDelta();
        ctx.state.clearDelta();
        yield createAiEvent({
          invocationId: ctx.invocationId,
          sessionId: ctx.sessionId,
          author: this.name,
          kind: 'state_delta',
          actions: { stateDelta: delta },
        });
      }
    } finally {
      if (doneCount < this.subAgents.length && !abortCtrl.signal.aborted) {
        abortCtrl.abort(new ValdevraAiError('CANCELLED', `ParallelAgent "${this.name}" cancelled`));
      }
      detachParent();
    }
  }
}

export function createParallelAgent(options: AiParallelAgentOptions): ParallelAgent {
  return new ParallelAgent(options);
}

export const parallelAgent = createParallelAgent;

// ============================================================================
// 3. LoopAgent
// ============================================================================

export interface AiLoopAgentOptions {
  name: string;
  description?: string;
  subAgents: AiAgent[];
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
  maxIterations?: number;
  iterationStateKey?: string;
  passOutputAsInput?: boolean;
  until?: (
    ctx: AiCallbackContext,
    iterationEvents: readonly AiEvent[],
    iteration: number
  ) => Promise<boolean> | boolean;
}

export class LoopAgent extends BaseAgent {
  private readonly options: AiLoopAgentOptions;

  constructor(options: AiLoopAgentOptions) {
    if (!isPlainObject(options)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'LoopAgent options must be a plain object');
    }
    const safeOpts = options as unknown as AiLoopAgentOptions;
    if (!Array.isArray(safeOpts.subAgents) || safeOpts.subAgents.length === 0) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `LoopAgent "${safeOpts.name}" requires at least one subAgent`
      );
    }
    super({
      name: safeOpts.name,
      description: safeOpts.description,
      subAgents: safeOpts.subAgents,
      plugins: Array.isArray(safeOpts.plugins) ? safeOpts.plugins : undefined,
      guardrails: Array.isArray(safeOpts.guardrails) ? safeOpts.guardrails : undefined,
    });
    this.options = safeOpts;
  }

  protected async *runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent> {
    const maxIterations = sanitizePositiveInt(this.options.maxIterations, 10);
    const iterationKey = this.options.iterationStateKey ?? 'temp:loopIteration';
    const passOutput = this.options.passOutputAsInput ?? true;
    let currentInput = input;

    for (let iteration = 0; iteration < maxIterations; iteration++) {
      if (ctx.signal.aborted) {
        throw new ValdevraAiError('CANCELLED', `LoopAgent "${this.name}" cancelled`);
      }

      ctx.state.set(iterationKey, iteration);
      const iterationEvents: AiEvent[] = [];
      let escalated = false;
      let pausedForApproval = false;

      for (const sub of this.subAgents) {
        const childCtx = ctx.spawnChild(sub.name);
        const stepEvents: AiEvent[] = [];
        for await (const ev of sub.runAsync(childCtx, currentInput)) {
          if (!ev || typeof ev !== 'object') continue;
          stepEvents.push(ev);
          iterationEvents.push(ev);
          if (ev.actions?.escalate) escalated = true;
          if (ev.kind === 'approval_required') pausedForApproval = true;
          yield ev;
        }
        if (passOutput) {
          currentInput = deriveNextInputFromEvents(stepEvents, currentInput);
        }
        if (pausedForApproval || escalated) break;
      }

      if (pausedForApproval || escalated) return;

      if (this.options.until) {
        const shouldStop = await this.options.until(toCallbackContext(ctx), iterationEvents, iteration);
        if (shouldStop) return;
      }
    }
  }
}

export function createLoopAgent(options: AiLoopAgentOptions): LoopAgent {
  return new LoopAgent(options);
}

export const loopAgent = createLoopAgent;

// ============================================================================
// 4. BranchAgent
// ============================================================================

export interface AiAgentBranchCase {
  id?: string;
  when: (ctx: AiCallbackContext, input?: AiMessage) => Promise<boolean> | boolean;
  agent: AiAgent;
}

export interface AiBranchAgentOptions {
  name: string;
  description?: string;
  branches: AiAgentBranchCase[];
  fallback?: AiAgent;
  noMatchBehavior?: 'error' | 'skip';
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
}

export class BranchAgent extends BaseAgent {
  private readonly options: AiBranchAgentOptions;

  constructor(options: AiBranchAgentOptions) {
    if (!isPlainObject(options)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'BranchAgent options must be a plain object');
    }
    const safeOpts = options as unknown as AiBranchAgentOptions;
    const branches = Array.isArray(safeOpts.branches) ? safeOpts.branches : [];
    for (const branch of branches) {
      if (!isPlainObject(branch) || typeof branch.when !== 'function' || !branch.agent || typeof branch.agent !== 'object') {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `BranchAgent "${safeOpts.name}" received an invalid branch definition`
        );
      }
    }
    if (branches.length === 0 && !safeOpts.fallback) {
      throw new ValdevraAiError(
        'INVALID_CONFIG',
        `BranchAgent "${safeOpts.name}" requires at least one branch or fallback agent`
      );
    }
    const allSubs = deduplicateAgentsByName([
      ...branches.map((b) => b.agent),
      ...(safeOpts.fallback ? [safeOpts.fallback] : []),
    ]);
    super({
      name: safeOpts.name,
      description: safeOpts.description,
      subAgents: allSubs,
      plugins: Array.isArray(safeOpts.plugins) ? safeOpts.plugins : undefined,
      guardrails: Array.isArray(safeOpts.guardrails) ? safeOpts.guardrails : undefined,
    });
    this.options = { ...safeOpts, branches };
  }

  protected async *runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent> {
    const cbCtx = toCallbackContext(ctx);
    let selected: AiAgent | undefined;

    for (const branch of this.options.branches) {
      if (await branch.when(cbCtx, input)) {
        selected = branch.agent;
        break;
      }
    }

    if (!selected) {
      selected = this.options.fallback;
    }

    if (!selected) {
      if (this.options.noMatchBehavior === 'skip') {
        return;
      }
      throw new ValdevraAiError(
        'AGENT_NOT_FOUND',
        `BranchAgent "${this.name}" matched no branch and has no fallback`
      );
    }

    const childCtx = ctx.spawnChild(selected.name);
    yield* selected.runAsync(childCtx, input);
  }
}

export function createBranchAgent(options: AiBranchAgentOptions): BranchAgent {
  return new BranchAgent(options);
}

export const branchAgent = createBranchAgent;

// ============================================================================
// 5. GraphAgent (Dependency-Aware DAG Topological Waves)
// ============================================================================

export interface AiGraphAgentNode {
  id: string;
  agent: AiAgent;
  dependsOn?: string[];
  when?: (ctx: AiCallbackContext, input?: AiMessage) => Promise<boolean> | boolean;
  mapInput?: (ctx: AiCallbackContext, initialInput?: AiMessage) => Promise<AiMessage | undefined> | AiMessage | undefined;
}

export interface AiGraphAgentOptions {
  name: string;
  description?: string;
  nodes: AiGraphAgentNode[];
  concurrency?: number;
  failFast?: boolean;
  skipIfDependencySkipped?: boolean;
  plugins?: AiAgentPlugin[];
  guardrails?: AiGuardrail[];
}

function compileGraphWaves(graphName: string, nodes: readonly AiGraphAgentNode[]): AiGraphAgentNode[][] {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new ValdevraAiError('INVALID_CONFIG', `GraphAgent "${graphName}" requires at least one node`);
  }

  const byId = new Map<string, AiGraphAgentNode>();
  for (const node of nodes) {
    if (!isPlainObject(node) || typeof node.id !== 'string' || !node.id.trim() || !node.agent || typeof node.agent !== 'object') {
      throw new ValdevraAiError('INVALID_CONFIG', `GraphAgent "${graphName}" node id must be non-empty and include an agent`);
    }
    if (byId.has(node.id)) {
      throw new ValdevraAiError('INVALID_CONFIG', `Duplicate node id "${node.id}" in GraphAgent "${graphName}"`);
    }
    byId.set(node.id, node as unknown as AiGraphAgentNode);
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const node of nodes) {
    const rawDeps = Array.isArray(node.dependsOn)
      ? (node.dependsOn as readonly unknown[]).filter((d: unknown): d is string => typeof d === 'string')
      : [];
    const deps: string[] = [...new Set<string>(rawDeps)];
    inDegree.set(node.id, deps.length);
    for (const dep of deps) {
      if (!byId.has(dep)) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `GraphAgent "${graphName}" node "${node.id}" depends on unknown node "${dep}"`
        );
      }
      if (dep === node.id) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `GraphAgent "${graphName}" node "${node.id}" cannot depend on itself`
        );
      }
      const list = dependents.get(dep) ?? [];
      list.push(node.id);
      dependents.set(dep, list);
    }
  }

  const waves: AiGraphAgentNode[][] = [];
  let ready: string[] = [];
  for (const node of nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      ready.push(node.id);
    }
  }

  let processed = 0;
  while (ready.length > 0) {
    const waveNodes = ready.map((id) => byId.get(id)!);
    waves.push(waveNodes);
    processed += waveNodes.length;

    const nextReady: string[] = [];
    for (const id of ready) {
      for (const childId of dependents.get(id) ?? []) {
        const deg = (inDegree.get(childId) ?? 1) - 1;
        inDegree.set(childId, deg);
        if (deg === 0) {
          nextReady.push(childId);
        }
      }
    }
    ready = nextReady;
  }

  if (processed !== nodes.length) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      `Cycle detected in GraphAgent "${graphName}" dependency graph`
    );
  }

  return waves;
}

export class GraphAgent extends BaseAgent {
  private readonly options: AiGraphAgentOptions;
  private readonly waves: AiGraphAgentNode[][];

  constructor(options: AiGraphAgentOptions) {
    if (!isPlainObject(options)) {
      throw new ValdevraAiError('INVALID_CONFIG', 'GraphAgent options must be a plain object');
    }
    const safeOpts = options as unknown as AiGraphAgentOptions;
    const waves = compileGraphWaves(safeOpts.name, safeOpts.nodes);
    super({
      name: safeOpts.name,
      description: safeOpts.description,
      subAgents: deduplicateAgentsByName(safeOpts.nodes.map((n) => n.agent)),
      plugins: Array.isArray(safeOpts.plugins) ? safeOpts.plugins : undefined,
      guardrails: Array.isArray(safeOpts.guardrails) ? safeOpts.guardrails : undefined,
    });
    this.options = safeOpts;
    this.waves = waves;
  }

  getExecutionWaves(): string[][] {
    return this.waves.map((wave) => wave.map((n) => n.id));
  }

  protected async *runInternal(
    ctx: AiInvocationContext,
    input?: AiMessage
  ): AsyncIterable<AiEvent> {
    const cbCtx = toCallbackContext(ctx);
    const skipped = new Set<string>();
    const skipOnSkippedDep = this.options.skipIfDependencySkipped ?? false;
    const failFast = this.options.failFast ?? true;

    for (const wave of this.waves) {
      if (ctx.signal.aborted) {
        throw new ValdevraAiError('CANCELLED', `GraphAgent "${this.name}" cancelled`);
      }

      const activeNodes: AiGraphAgentNode[] = [];
      for (const node of wave) {
        if (skipOnSkippedDep && (Array.isArray(node.dependsOn) ? node.dependsOn : []).some((d) => skipped.has(d))) {
          skipped.add(node.id);
          continue;
        }
        if (node.when && !(await node.when(cbCtx, input))) {
          skipped.add(node.id);
          continue;
        }
        activeNodes.push(node);
      }

      if (activeNodes.length === 0) continue;

      if (activeNodes.length === 1) {
        const node = activeNodes[0];
        const nodeInput = node.mapInput ? await node.mapInput(cbCtx, input) : input;
        const childCtx = ctx.spawnChild(node.agent.name);
        let paused = false;
        for await (const ev of node.agent.runAsync(childCtx, nodeInput)) {
          if (ev.kind === 'approval_required') paused = true;
          yield ev;
        }
        if (paused) return;
        continue;
      }

      const limit = sanitizePositiveInt(
        this.options.concurrency,
        activeNodes.length,
        activeNodes.length
      );
      const abortCtrl = new AbortController();
      const detachParent = mergeSignal(ctx.signal, abortCtrl);
      const queue: AiEvent[] = [];
      let notify: (() => void) | null = null;
      let firstError: unknown = null;
      let activeWorkers = 0;
      let nextIdx = 0;
      let doneCount = 0;
      let paused = false;

      const wake = () => {
        const fn = notify;
        notify = null;
        fn?.();
      };

      const runNode = async (node: AiGraphAgentNode) => {
        const branchName = `${ctx.branch ? `${ctx.branch}.` : ''}${this.name}.node_${node.id}`;
        const childBase = ctx.spawnChild(node.agent.name, { branch: branchName });
        const childCtx: AiInvocationContext = {
          ...childBase,
          signal: abortCtrl.signal,
        };
        try {
          const nodeInput = node.mapInput ? await node.mapInput(cbCtx, input) : input;
          for await (const ev of node.agent.runAsync(childCtx, nodeInput)) {
            if (ev.kind === 'approval_required') paused = true;
            queue.push(ev);
            wake();
          }
        } catch (err) {
          if (firstError === null) {
            firstError = err;
            if (failFast) abortCtrl.abort(err);
          }
        } finally {
          doneCount += 1;
          activeWorkers -= 1;
          pump();
          wake();
        }
      };

      const pump = () => {
        while (activeWorkers < limit && nextIdx < activeNodes.length && !(failFast && firstError !== null)) {
          const node = activeNodes[nextIdx++];
          activeWorkers += 1;
          void runNode(node);
        }
      };

      try {
        pump();
        while (doneCount < activeNodes.length || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift()!;
            continue;
          }
          if (failFast && firstError !== null && activeWorkers === 0) {
            break;
          }
          await new Promise<void>((resolve) => {
            notify = resolve;
          });
        }
        if (firstError !== null) {
          throw firstError;
        }
        if (paused) return;
      } finally {
        if (doneCount < activeNodes.length && !abortCtrl.signal.aborted) {
          abortCtrl.abort(new ValdevraAiError('CANCELLED', `GraphAgent "${this.name}" cancelled`));
        }
        detachParent();
      }
    }
  }
}

export function createGraphAgent(options: AiGraphAgentOptions): GraphAgent {
  return new GraphAgent(options);
}

export const graphAgent = createGraphAgent;
