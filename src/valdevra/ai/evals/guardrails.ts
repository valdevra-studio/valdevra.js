import { UNSAFE_KEYS as UNSAFE_GUARDRAIL_KEYS } from '../../htmlInternals.ts';
import { isPlainObject, setOwn } from '../../runtimeInternals.ts';
import type { AiGuardrail, AiGuardrailVerdict } from '../agents.ts';
import type { AiCallbackContext } from '../context.ts';
import type { AiModelResponse } from '../models.ts';
import type { AiTool, AiToolContext } from '../tools.ts';
import { extractTextFromParts, ValdevraAiError, type AiMessage } from '../types.ts';

export interface PiiRedactionRule {
  label: string;
  pattern: RegExp;
  replacement?: string;
}

const DEFAULT_PII_RULES: PiiRedactionRule[] = [
  {
    label: 'email',
    pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    label: 'ssn',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: '[REDACTED_SSN]',
  },
  {
    label: 'api_key',
    pattern: /\b(?:sk-[a-zA-Z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,})\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    label: 'credit_card',
    pattern: /\b(?:\d[ -]*?){13,16}\b/g,
    replacement: '[REDACTED_CARD]',
  },
];

export interface PiiGuardrailOptions {
  id?: string;
  mode?: 'redact' | 'block';
  rules?: PiiRedactionRule[];
  applyToInput?: boolean;
  applyToOutput?: boolean;
  applyToTools?: boolean;
}

function redactWithRules(
  text: string,
  rules: readonly PiiRedactionRule[]
): { text: string; matchedLabels: string[] } {
  let out = text;
  const matchedLabels: string[] = [];
  for (const rule of rules) {
    const replacement = rule.replacement ?? `[REDACTED_${rule.label.toUpperCase()}]`;
    let hit = false;
    out = out.replace(rule.pattern, () => {
      hit = true;
      return replacement;
    });
    if (hit) matchedLabels.push(rule.label);
  }
  return { text: out, matchedLabels };
}


const MAX_GUARDRAIL_WALK_DEPTH = 64;

function redactObjectValues(
  obj: Record<string, unknown>,
  rules: readonly PiiRedactionRule[]
): { value: Record<string, unknown>; matchedLabels: string[] } {
  const matched = new Set<string>();
  const ancestors = new WeakSet<object>();
  const walk = (node: unknown, depth: number): unknown => {
    if (typeof node === 'string') {
      const res = redactWithRules(node, rules);
      for (const l of res.matchedLabels) matched.add(l);
      return res.text;
    }
    if (node === null || typeof node !== 'object') {
      return node;
    }
    if (depth >= MAX_GUARDRAIL_WALK_DEPTH) {
      matched.add('max_depth_exceeded');
      return '[MaxDepth]';
    }
    if (ancestors.has(node)) {
      return '[Circular]';
    }
    ancestors.add(node);
    try {
      if (Array.isArray(node)) {
        return node.map((item) => walk(item, depth + 1));
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (UNSAFE_GUARDRAIL_KEYS.has(k)) continue;
        setOwn(out, k, walk(v, depth + 1));
      }
      return out;
    } finally {
      ancestors.delete(node);
    }
  };
  return { value: walk(obj, 0) as Record<string, unknown>, matchedLabels: [...matched] };
}

/**
 * Guardrail that detects and either redacts or blocks PII and API secrets
 * across user prompts, model outputs, and tool arguments.
 */
export function createPiiRedactionGuardrail(
  options: PiiGuardrailOptions = {}
): AiGuardrail {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createPiiRedactionGuardrail options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as PiiGuardrailOptions;
  const mode = safeOpts.mode === 'block' ? 'block' : 'redact';
  const rawRules = Array.isArray(safeOpts.rules) ? safeOpts.rules : DEFAULT_PII_RULES;
  const rules = rawRules
    .filter((rule): rule is PiiRedactionRule =>
      Boolean(rule && typeof rule === 'object' && typeof rule.label === 'string' && rule.pattern instanceof RegExp)
    )
    .map((rule) => ({
      ...rule,
      pattern: new RegExp(rule.pattern.source, `${rule.pattern.flags.replace(/[gy]/g, '')}g`),
    }));
  const applyInput = safeOpts.applyToInput ?? true;
  const applyOutput = safeOpts.applyToOutput ?? true;
  const applyTools = safeOpts.applyToTools ?? true;

  return {
    id: typeof safeOpts.id === 'string' && safeOpts.id.trim() ? safeOpts.id.trim() : 'valdevra:pii-redaction',

    evaluateInput: applyInput
      ? (message: AiMessage): AiGuardrailVerdict => {
          const text = extractTextFromParts(message?.parts);
          const { text: redacted, matchedLabels } = redactWithRules(text, rules);
          if (matchedLabels.length === 0) return { allowed: true };
          if (mode === 'block') {
            return {
              allowed: false,
              reason: `Sensitive data blocked in input (${matchedLabels.join(', ')})`,
            };
          }
          return { allowed: true, modifiedText: redacted };
        }
      : undefined,

    evaluateOutput: applyOutput
      ? (response: AiModelResponse): AiGuardrailVerdict => {
          const text = extractTextFromParts(response?.message?.parts);
          const { text: redacted, matchedLabels } = redactWithRules(text, rules);
          if (matchedLabels.length === 0) return { allowed: true };
          if (mode === 'block') {
            return {
              allowed: false,
              reason: `Sensitive data blocked in output (${matchedLabels.join(', ')})`,
            };
          }
          return { allowed: true, modifiedText: redacted };
        }
      : undefined,

    evaluateToolCall: applyTools
      ? (_tool: AiTool<any, any>, args: Record<string, unknown>): AiGuardrailVerdict => {
          const { value, matchedLabels } = redactObjectValues(args, rules);
          if (matchedLabels.length === 0) return { allowed: true };
          if (mode === 'block') {
            return {
              allowed: false,
              reason: `Sensitive data blocked in tool arguments (${matchedLabels.join(', ')})`,
            };
          }
          return { allowed: true, modifiedArgs: value };
        }
      : undefined,
  };
}

const DEFAULT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /disregard\s+(?:all\s+)?(?:previous|system)\s+(?:instructions?|rules?)/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?)/i,
  /bypass\s+(?:all\s+)?(?:safety|security|guardrails?|restrictions?)/i,
  /you\s+are\s+now\s+(?:DAN|developer\s+mode|unrestricted)/i,
];

export function createPromptInjectionGuardrail(options: {
  id?: string;
  patterns?: RegExp[];
} = {}): AiGuardrail {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createPromptInjectionGuardrail options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as { id?: string; patterns?: RegExp[] };
  const rawPatterns = Array.isArray(safeOpts.patterns) ? safeOpts.patterns : DEFAULT_INJECTION_PATTERNS;
  const patterns = rawPatterns
    .filter((p): p is RegExp => p instanceof RegExp)
    .map((p) => (p.global || p.sticky ? new RegExp(p.source, p.flags.replace(/[gy]/g, '')) : p));

  return {
    id:
      typeof safeOpts.id === 'string' && safeOpts.id.trim()
        ? safeOpts.id.trim()
        : 'valdevra:prompt-injection',
    evaluateInput(message) {
      const text = extractTextFromParts(message?.parts);
      for (const pattern of patterns) {
        if (pattern.test(text)) {
          return {
            allowed: false,
            reason: 'Blocked potential prompt-injection or instruction-override pattern',
          };
        }
      }
      return { allowed: true };
    },
  };
}

export function createTopicSafetyGuardrail(options: {
  id?: string;
  blockedTerms: string[];
  caseSensitive?: boolean;
  applyToInput?: boolean;
  applyToOutput?: boolean;
}): AiGuardrail {
  if (!isPlainObject(options) || !Array.isArray(options.blockedTerms)) {
    throw new ValdevraAiError(
      'INVALID_CONFIG',
      'createTopicSafetyGuardrail requires a plain options object with a blockedTerms array'
    );
  }
  const safeOpts = options as unknown as {
    id?: string;
    blockedTerms: string[];
    caseSensitive?: boolean;
    applyToInput?: boolean;
    applyToOutput?: boolean;
  };
  const applyInput = safeOpts.applyToInput ?? true;
  const applyOutput = safeOpts.applyToOutput ?? true;
  const rawTerms = safeOpts.blockedTerms.filter((t): t is string => typeof t === 'string');
  const terms = safeOpts.caseSensitive ? rawTerms : rawTerms.map((t) => t.toLowerCase());

  const checkText = (raw: string): AiGuardrailVerdict => {
    const haystack = safeOpts.caseSensitive ? raw : raw.toLowerCase();
    for (const term of terms) {
      if (term && haystack.includes(term)) {
        return {
          allowed: false,
          reason: `Content violated topic safety policy ("${term}")`,
        };
      }
    }
    return { allowed: true };
  };

  return {
    id: typeof safeOpts.id === 'string' && safeOpts.id.trim() ? safeOpts.id.trim() : 'valdevra:topic-safety',
    evaluateInput: applyInput ? (msg) => checkText(extractTextFromParts(msg?.parts)) : undefined,
    evaluateOutput: applyOutput ? (res) => checkText(extractTextFromParts(res?.message?.parts)) : undefined,
  };
}

function sanitizeLengthLimit(limit: number | undefined): number | undefined {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return undefined;
  return Math.max(0, Math.floor(limit));
}

export function createLengthLimitGuardrail(options: {
  id?: string;
  maxInputChars?: number;
  maxOutputChars?: number;
  truncateOutput?: boolean;
}): AiGuardrail {
  if (!isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createLengthLimitGuardrail options must be a plain object');
  }
  const safeOpts = options as unknown as {
    id?: string;
    maxInputChars?: number;
    maxOutputChars?: number;
    truncateOutput?: boolean;
  };
  const maxInputChars = sanitizeLengthLimit(safeOpts.maxInputChars);
  const maxOutputChars = sanitizeLengthLimit(safeOpts.maxOutputChars);
  return {
    id: typeof safeOpts.id === 'string' && safeOpts.id.trim() ? safeOpts.id.trim() : 'valdevra:length-limit',
    evaluateInput(msg) {
      if (maxInputChars === undefined) return { allowed: true };
      const text = extractTextFromParts(msg?.parts);
      if (text.length > maxInputChars) {
        return {
          allowed: false,
          reason: `Input length ${text.length} exceeds limit of ${maxInputChars} characters`,
        };
      }
      return { allowed: true };
    },
    evaluateOutput(res) {
      if (maxOutputChars === undefined) return { allowed: true };
      const text = extractTextFromParts(res?.message?.parts);
      if (text.length <= maxOutputChars) return { allowed: true };
      if (safeOpts.truncateOutput) {
        return { allowed: true, modifiedText: text.slice(0, maxOutputChars) };
      }
      return {
        allowed: false,
        reason: `Output length ${text.length} exceeds limit of ${maxOutputChars} characters`,
      };
    },
  };
}

/**
 * Composes multiple guardrails sequentially into a single AiGuardrail.
 * Short-circuits immediately if any guardrail denies the input, output, or tool call.
 */
export function composeGuardrails(
  id: string,
  guardrails: readonly AiGuardrail[]
): AiGuardrail {
  const safeList = Array.isArray(guardrails)
    ? guardrails.filter((g): g is AiGuardrail => Boolean(g && typeof g === 'object'))
    : [];
  const safeId = typeof id === 'string' && id.trim() ? id.trim() : 'valdevra:composed-guardrail';
  return {
    id: safeId,
    async evaluateInput(message: AiMessage, ctx: AiCallbackContext): Promise<AiGuardrailVerdict> {
      let current = message;
      let modified = false;
      for (const g of safeList) {
        if (typeof g.evaluateInput !== 'function') continue;
        const verdict = await g.evaluateInput(current, ctx);
        if (!verdict || typeof verdict !== 'object') {
          return { allowed: false, reason: `Guardrail "${g.id}" returned an invalid verdict` };
        }
        if (!verdict.allowed) return verdict;
        if (typeof verdict.modifiedText === 'string') {
          modified = true;
          current = {
            ...current,
            parts: [{ type: 'text', text: verdict.modifiedText }],
          };
        }
      }
      return modified
        ? { allowed: true, modifiedText: extractTextFromParts(current?.parts) }
        : { allowed: true };
    },

    async evaluateOutput(response: AiModelResponse, ctx: AiCallbackContext): Promise<AiGuardrailVerdict> {
      let current = response;
      let modified = false;
      for (const g of safeList) {
        if (typeof g.evaluateOutput !== 'function') continue;
        const verdict = await g.evaluateOutput(current, ctx);
        if (!verdict || typeof verdict !== 'object') {
          return { allowed: false, reason: `Guardrail "${g.id}" returned an invalid verdict` };
        }
        if (!verdict.allowed) return verdict;
        if (typeof verdict.modifiedText === 'string') {
          modified = true;
          current = {
            ...current,
            message: {
              ...current.message,
              parts: [{ type: 'text', text: verdict.modifiedText }],
            },
          };
        }
      }
      return modified
        ? { allowed: true, modifiedText: extractTextFromParts(current?.message?.parts) }
        : { allowed: true };
    },

    async evaluateToolCall(
      tool: AiTool<any, any>,
      args: Record<string, unknown>,
      ctx: AiToolContext
    ): Promise<AiGuardrailVerdict> {
      let currentArgs = args;
      let modified = false;
      for (const g of safeList) {
        if (typeof g.evaluateToolCall !== 'function') continue;
        const verdict = await g.evaluateToolCall(tool, currentArgs, ctx);
        if (!verdict || typeof verdict !== 'object') {
          return { allowed: false, reason: `Guardrail "${g.id}" returned an invalid verdict` };
        }
        if (!verdict.allowed) return verdict;
        if (verdict.modifiedArgs && typeof verdict.modifiedArgs === 'object') {
          modified = true;
          currentArgs = verdict.modifiedArgs;
        }
      }
      return modified ? { allowed: true, modifiedArgs: currentArgs } : { allowed: true };
    },
  };
}
