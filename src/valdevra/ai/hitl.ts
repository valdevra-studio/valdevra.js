import type { AuditLog } from '../governance.ts';
import { isIsoExpired, isPlainObject, toSafeIso } from '../runtimeInternals.ts';
import type { AiTool, AiToolContext, AiToolDefinition } from './tools.ts';
import { defineTool } from './tools.ts';
import { ValdevraAiError } from './types.ts';

export type AiApprovalStatus = 'pending' | 'approved' | 'rejected' | 'consumed' | 'expired';

export interface AiApprovalTicket {
  readonly ticketId: string;
  readonly toolName: string;
  readonly callId: string;
  readonly invocationId: string;
  readonly args: Record<string, unknown>;
  readonly actorId?: string;
  readonly reason: string;
  readonly status: AiApprovalStatus;
  readonly createdAt: string;
  readonly expiresAt: string | null;
  readonly decidedBy?: string;
  readonly decidedAt?: string;
  readonly decisionReason?: string;
}

export interface CreateApprovalManagerOptions {
  defaultTtlMs?: number;
  maxTickets?: number;
  auditLog?: AuditLog;
}

export interface AiApprovalManager {
  request(input: {
    toolName: string;
    callId: string;
    invocationId: string;
    args: Record<string, unknown>;
    actorId?: string;
    reason?: string;
    ttlMs?: number;
  }): AiApprovalTicket;
  get(ticketId: string): AiApprovalTicket | null;
  listPending(invocationId?: string): AiApprovalTicket[];
  approve(ticketId: string, reviewerId: string, note?: string): AiApprovalTicket;
  reject(ticketId: string, reviewerId: string, reason?: string): AiApprovalTicket;
  consumeApproved(ticketId: string, expectedToolName?: string): AiApprovalTicket;
}

let ticketSeq = 0;

function nextTicketId(): string {
  ticketSeq += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `apr_${globalThis.crypto.randomUUID()}`;
  }
  return `apr_${Date.now().toString(36)}_${ticketSeq.toString(36)}`;
}

export function createApprovalManager(
  options: CreateApprovalManagerOptions = {}
): AiApprovalManager {
  if (options !== undefined && !isPlainObject(options)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Approval manager options must be a plain object');
  }
  const safeOpts = (options ?? {}) as unknown as CreateApprovalManagerOptions;
  const tickets = new Map<string, AiApprovalTicket>();
  const defaultTtlMs = safeOpts.defaultTtlMs ?? 15 * 60_000;
  if (typeof defaultTtlMs !== 'number' || !Number.isFinite(defaultTtlMs) || defaultTtlMs < 0) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Approval manager defaultTtlMs must be a finite non-negative number');
  }
  const maxTickets = safeOpts.maxTickets ?? 1_000;
  if (typeof maxTickets !== 'number' || !Number.isFinite(maxTickets) || maxTickets < 1) {
    throw new ValdevraAiError('INVALID_CONFIG', 'Approval manager maxTickets must be a positive finite number');
  }

  function pruneIfNeeded(): void {
    if (tickets.size < maxTickets) return;
    for (const [id, raw] of tickets.entries()) {
      const current = refreshExpiry(raw);
      if (current.status !== 'pending') {
        tickets.delete(id);
        if (tickets.size < maxTickets) return;
      }
    }
    while (tickets.size >= maxTickets) {
      const oldest = tickets.keys().next().value;
      if (!oldest) break;
      tickets.delete(oldest);
    }
  }

  function refreshExpiry(ticket: AiApprovalTicket): AiApprovalTicket {
    if (
      (ticket.status === 'pending' || ticket.status === 'approved') &&
      isIsoExpired(ticket.expiresAt)
    ) {
      const expired: AiApprovalTicket = { ...ticket, status: 'expired' };
      tickets.set(ticket.ticketId, expired);
      return expired;
    }
    return ticket;
  }

  return {
    request(input) {
      if (!isPlainObject(input)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval ticket input must be a plain object');
      }
      if (typeof input.toolName !== 'string' || !input.toolName.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval ticket toolName must be a non-empty string');
      }
      if (typeof input.callId !== 'string' || !input.callId.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval ticket callId must be a non-empty string');
      }
      if (typeof input.invocationId !== 'string' || !input.invocationId.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval ticket invocationId must be a non-empty string');
      }
      if (!isPlainObject(input.args)) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval ticket args must be a plain object');
      }
      const ticketId = nextTicketId();
      const ttl = input.ttlMs ?? defaultTtlMs;
      if (typeof ttl !== 'number' || !Number.isFinite(ttl) || ttl < 0) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval ticket ttlMs must be a finite non-negative number');
      }
      let clonedArgs: Record<string, unknown>;
      try {
        clonedArgs = structuredClone(input.args);
      } catch (err) {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Approval ticket args must be structured-cloneable: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      pruneIfNeeded();
      const now = Date.now();
      const expiresAt =
        ttl > 0
          ? (toSafeIso(now + ttl) ?? new Date(8_640_000_000_000_000).toISOString())
          : null;
      const ticket: AiApprovalTicket = {
        ticketId,
        toolName: input.toolName,
        callId: input.callId,
        invocationId: input.invocationId,
        args: clonedArgs,
        actorId: input.actorId,
        reason: input.reason ?? `Human approval required before running "${input.toolName}"`,
        status: 'pending',
        createdAt: new Date(now).toISOString(),
        expiresAt,
      };
      tickets.set(ticketId, ticket);
      safeOpts.auditLog?.record({
        category: 'permission',
        action: 'ai:approval_requested',
        outcome: 'allowed',
        actorId: input.actorId,
        resource: input.toolName,
        detail: ticket.reason,
        metadata: { ticketId, invocationId: input.invocationId },
      });
      return structuredClone(ticket);
    },

    get(ticketId) {
      if (typeof ticketId !== 'string') return null;
      const hit = tickets.get(ticketId);
      return hit ? structuredClone(refreshExpiry(hit)) : null;
    },

    listPending(invocationId) {
      const out: AiApprovalTicket[] = [];
      for (const raw of tickets.values()) {
        const current = refreshExpiry(raw);
        if (current.status !== 'pending') continue;
        if (invocationId !== undefined && current.invocationId !== invocationId) continue;
        out.push(structuredClone(current));
      }
      return out;
    },

    approve(ticketId, reviewerId, note) {
      if (typeof reviewerId !== 'string' || !reviewerId.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Approval reviewerId must be a non-empty string');
      }
      const raw = typeof ticketId === 'string' ? tickets.get(ticketId) : undefined;
      if (!raw) {
        throw new ValdevraAiError('INVALID_CONFIG', `Approval ticket "${ticketId}" not found`);
      }
      const current = refreshExpiry(raw);
      if (current.status === 'expired') {
        throw new ValdevraAiError('TIMEOUT', `Approval ticket "${ticketId}" has expired`);
      }
      if (current.status !== 'pending') {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Approval ticket "${ticketId}" cannot be approved from status "${current.status}"`
        );
      }
      const updated: AiApprovalTicket = {
        ...current,
        status: 'approved',
        decidedBy: reviewerId,
        decidedAt: new Date().toISOString(),
        ...(note ? { decisionReason: note } : {}),
      };
      tickets.set(ticketId, updated);
      safeOpts.auditLog?.record({
        category: 'permission',
        action: 'ai:approval_granted',
        outcome: 'allowed',
        actorId: reviewerId,
        resource: current.toolName,
        metadata: { ticketId, invocationId: current.invocationId },
      });
      return structuredClone(updated);
    },

    reject(ticketId, reviewerId, reason) {
      if (typeof reviewerId !== 'string' || !reviewerId.trim()) {
        throw new ValdevraAiError('INVALID_CONFIG', 'Rejection reviewerId must be a non-empty string');
      }
      const raw = typeof ticketId === 'string' ? tickets.get(ticketId) : undefined;
      if (!raw) {
        throw new ValdevraAiError('INVALID_CONFIG', `Approval ticket "${ticketId}" not found`);
      }
      const current = refreshExpiry(raw);
      if (current.status !== 'pending') {
        throw new ValdevraAiError(
          'INVALID_CONFIG',
          `Approval ticket "${ticketId}" cannot be rejected from status "${current.status}"`
        );
      }
      const updated: AiApprovalTicket = {
        ...current,
        status: 'rejected',
        decidedBy: reviewerId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason ?? 'Rejected by reviewer',
      };
      tickets.set(ticketId, updated);
      safeOpts.auditLog?.record({
        category: 'permission',
        action: 'ai:approval_rejected',
        outcome: 'denied',
        actorId: reviewerId,
        resource: current.toolName,
        detail: updated.decisionReason,
        metadata: { ticketId, invocationId: current.invocationId },
      });
      return structuredClone(updated);
    },

    consumeApproved(ticketId, expectedToolName) {
      const raw = typeof ticketId === 'string' ? tickets.get(ticketId) : undefined;
      if (!raw) {
        throw new ValdevraAiError('TOOL_PERMISSION_DENIED', `Approval ticket "${ticketId}" not found`);
      }
      const current = refreshExpiry(raw);
      if (expectedToolName && current.toolName !== expectedToolName) {
        throw new ValdevraAiError(
          'TOOL_PERMISSION_DENIED',
          `Approval ticket "${ticketId}" is bound to tool "${current.toolName}", not "${expectedToolName}"`
        );
      }
      if (current.status === 'rejected') {
        throw new ValdevraAiError(
          'TOOL_PERMISSION_DENIED',
          current.decisionReason ?? `Approval ticket "${ticketId}" was rejected`
        );
      }
      if (current.status === 'expired') {
        throw new ValdevraAiError('TIMEOUT', `Approval ticket "${ticketId}" has expired`);
      }
      if (current.status !== 'approved') {
        throw new ValdevraAiError(
          'APPROVAL_REQUIRED',
          `Approval ticket "${ticketId}" is "${current.status}" (requires approval)`,
          { cause: current }
        );
      }
      const consumed: AiApprovalTicket = { ...current, status: 'consumed' };
      tickets.set(ticketId, consumed);
      return structuredClone(consumed);
    },
  };
}

export interface CreateApprovalToolOptions<TInput = Record<string, unknown>, TOutput = unknown>
  extends AiToolDefinition<TInput, TOutput> {
  approvalReason?: string | ((input: TInput, ctx: AiToolContext) => string);
}

/**
 * Marks a tool as requiring explicit Human-in-the-Loop approval before execution.
 */
export function createApprovalTool<TInput = Record<string, unknown>, TOutput = unknown>(
  def: CreateApprovalToolOptions<TInput, TOutput>
): AiTool<TInput, TOutput> {
  if (!isPlainObject(def)) {
    throw new ValdevraAiError('INVALID_CONFIG', 'createApprovalTool definition must be a plain object');
  }
  const safeDef = def as unknown as CreateApprovalToolOptions<TInput, TOutput>;
  return defineTool<TInput, TOutput>({
    ...safeDef,
    requiresApproval: safeDef.requiresApproval ?? true,
    approvalReason: safeDef.approvalReason,
  });
}
