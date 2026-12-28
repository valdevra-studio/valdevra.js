import { isPlainObject } from '../../runtimeInternals.ts';
import type { AiCallbackContext } from '../context.ts';
import type { AiModelRequest, AiModelResponse } from '../models.ts';
import { ValdevraAiError, type AiPart } from '../types.ts';

export interface AiPlanner {
  readonly id: string;
  buildPlanningInstruction?(ctx: AiCallbackContext): Promise<string | undefined> | string | undefined;
  prepareRequest?(
    ctx: AiCallbackContext,
    request: AiModelRequest,
    stepIndex: number
  ): Promise<AiModelRequest> | AiModelRequest;
  processResponse?(
    ctx: AiCallbackContext,
    response: AiModelResponse,
    stepIndex: number
  ): Promise<{ response: AiModelResponse; note?: string }> | { response: AiModelResponse; note?: string };
}

export interface BuiltInPlannerOptions {
  id?: string;
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
  instruction?: string;
}

export function createBuiltInPlanner(options: BuiltInPlannerOptions = {}): AiPlanner {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createBuiltInPlanner options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as BuiltInPlannerOptions;
  const effort =
    safeOpts.reasoningEffort === 'none' ||
    safeOpts.reasoningEffort === 'low' ||
    safeOpts.reasoningEffort === 'medium' ||
    safeOpts.reasoningEffort === 'high'
      ? safeOpts.reasoningEffort
      : 'medium';
  const id =
    typeof safeOpts.id === 'string' && safeOpts.id.trim()
      ? safeOpts.id.trim()
      : 'valdevra:builtin-planner';
  const instruction = typeof safeOpts.instruction === 'string' ? safeOpts.instruction : undefined;
  return {
    id,
    buildPlanningInstruction() {
      return instruction;
    },
    prepareRequest(_ctx, request) {
      if (!request || typeof request !== 'object' || Array.isArray(request)) {
        return request;
      }
      const safeConfig = isPlainObject(request.config)
        ? (request.config as unknown as NonNullable<AiModelRequest['config']>)
        : {};
      return {
        ...request,
        config: {
          ...safeConfig,
          reasoningEffort: safeConfig.reasoningEffort ?? effort,
        },
      };
    },
  };
}

export interface PlanReActPlannerOptions {
  id?: string;
  includeReasoningParts?: boolean;
}

const REACT_PLANNING_GUIDE = [
  'Follow structured planning before taking actions or giving a final response:',
  '- Put your internal reasoning and plan inside [PLAN]...[/PLAN] or [THOUGHT]...[/THOUGHT].',
  '- When you have enough information, provide the user-facing response after [FINAL_ANSWER].',
].join('\n');

function splitReActBlocks(text: string): { reasoning: string[]; answer: string } {
  const reasoning: string[] = [];
  let working = text;

  const blockRe = /\[(PLAN|THOUGHT|REASONING)\]([\s\S]*?)\[\/\1\]/gi;
  working = working.replace(blockRe, (_m, _tag, inner: string) => {
    const trimmed = inner.trim();
    if (trimmed) reasoning.push(trimmed);
    return '';
  });

  const finalIdx = working.search(/\[FINAL_ANSWER\]/i);
  if (finalIdx >= 0) {
    const pre = working.slice(0, finalIdx).trim();
    if (pre && !reasoning.includes(pre)) {
      reasoning.push(pre);
    }
    const post = working.slice(finalIdx + '[FINAL_ANSWER]'.length).trim();
    return { reasoning, answer: post };
  }

  return { reasoning, answer: working.trim() };
}

export function createPlanReActPlanner(options: PlanReActPlannerOptions = {}): AiPlanner {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createPlanReActPlanner options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as PlanReActPlannerOptions;
  const includeReasoningParts =
    typeof safeOpts.includeReasoningParts === 'boolean' ? safeOpts.includeReasoningParts : true;
  const id =
    typeof safeOpts.id === 'string' && safeOpts.id.trim()
      ? safeOpts.id.trim()
      : 'valdevra:plan-react-planner';
  return {
    id,
    buildPlanningInstruction() {
      return REACT_PLANNING_GUIDE;
    },
    processResponse(_ctx, response) {
      if (!response || typeof response !== 'object' || Array.isArray(response)) {
        return { response };
      }
      const nextParts: AiPart[] = [];
      let extractedNote: string | undefined;

      const rawParts =
        response.message && typeof response.message === 'object' && Array.isArray(response.message.parts)
          ? response.message.parts
          : [];
      for (const part of rawParts) {
        if (!part || typeof part !== 'object') continue;
        if (part.type !== 'text') {
          nextParts.push(part);
          continue;
        }
        if (typeof part.text !== 'string') continue;
        const parsed = splitReActBlocks(part.text);
        if (parsed.reasoning.length > 0) {
          extractedNote = parsed.reasoning.join('\n');
          if (includeReasoningParts) {
            for (const r of parsed.reasoning) {
              nextParts.push({ type: 'reasoning', text: r });
            }
          }
        }
        if (parsed.answer.length > 0) {
          nextParts.push({ type: 'text', text: parsed.answer });
        }
      }

      if (nextParts.length === 0) {
        return { response };
      }

      return {
        response: {
          ...response,
          message: {
            ...response.message,
            parts: nextParts,
          },
        },
        note: extractedNote,
      };
    },
  };
}
