import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuditLog, createCapabilityRegistry } from './governance.ts';
import { createServerAiPlatform } from './aiServerRuntime.ts';

test('createServerAiPlatform runs guarded AI turns, HITL rollout approvals, MCP tools, and A2A RPC', async () => {
  const auditLog = createAuditLog({ maxEvents: 100 });
  const capabilities = createCapabilityRegistry({ auditLog });

  const platform = createServerAiPlatform({
    release: '1.0.0',
    auditLog,
    capabilities,
    getProjects: () => [
      {
        id: 'prj_core_01',
        name: 'valdevra-edge-gateway',
        target: 'edge',
        region: 'eu-west',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ],
    getHealthSummary: () => ({
      ok: true,
      status: 'healthy',
      uptimeSec: 42,
      requestsServed: 7,
      wsClients: 1,
    }),
  });

  await platform.seed();

  const status = await platform.getStatus();
  assert.equal(status.agents[0]?.name, 'server-coordinator');
  assert.ok(status.mcpTools.some((t) => t.name === 'lookup_project'));
  assert.ok(status.memoryEntries >= 2);
  assert.equal(status.a2aAgentCard.skills.length, 2);

  // 1. Cluster health tool execution
  const healthRun = await platform.runTurn({
    userId: 'test-dev',
    sessionId: 'sess-health',
    message: 'Check live cluster health metrics',
  });
  assert.match(healthRun.finalText, /healthy/i);

  // 2. PII redaction guardrail check
  const piiRun = await platform.runTurn({
    userId: 'test-dev',
    sessionId: 'sess-pii',
    message: 'Reach me at secret-user@valdevra.dev please',
  });
  assert.ok(piiRun.finalText.includes('[REDACTED_EMAIL]'));
  assert.equal(piiRun.finalText.includes('secret-user@valdevra.dev'), false);

  // 3. HITL approval pause + resume
  const gatedRun = await platform.runTurn({
    userId: 'test-dev',
    sessionId: 'sess-hitl',
    message: 'Approve edge rollout for valdevra-edge-gateway',
  });
  assert.equal(gatedRun.pendingApprovals.length, 1);
  const ticketId = gatedRun.pendingApprovals[0]!.ticketId;

  const approvedRun = await platform.approveTurn({
    userId: 'test-dev',
    sessionId: 'sess-hitl',
    ticketId,
    approved: true,
  });
  assert.equal(approvedRun.pendingApprovals.length, 0);
  assert.match(approvedRun.finalText, /Production rollout approved/i);
  assert.equal(approvedRun.state.lastRolloutProject, 'valdevra-edge-gateway');

  // 4. MCP JSON-RPC tools/call
  const mcpRes = await platform.mcpServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'm1',
    method: 'tools/call',
    params: { name: 'lookup_project', arguments: { query: 'gateway' } },
  });
  assert.ok(mcpRes?.result);
  const mcpText = JSON.stringify(mcpRes.result);
  assert.ok(mcpText.includes('valdevra-edge-gateway'));

  // 5. A2A JSON-RPC message/send
  const a2aRes = await platform.a2aServer.handleJsonRpc({
    jsonrpc: '2.0',
    id: 'a1',
    method: 'message/send',
    params: {
      message: {
        role: 'user',
        parts: [{ kind: 'text', text: 'Inspect project inventory' }],
      },
    },
  });
  assert.ok(a2aRes.result);
  assert.ok(JSON.stringify(a2aRes.result).includes('valdevra-edge-gateway'));

  // 6. Registered AI capability invocation
  const capRes = await capabilities.invoke('ai:health-probe', {}, { grantedPermissions: ['runtime:read'] });
  assert.equal((capRes.output as { agent: string }).agent, 'server-coordinator');
});

test('createServerAiPlatform concurrent cold-start seed() runs once (single-flight)', async () => {
  const auditLog = createAuditLog({ maxEvents: 20 });
  const platform = createServerAiPlatform({
    release: '1.1.1',
    auditLog,
    getProjects: () => [],
    getHealthSummary: () => ({ ok: true, status: 'healthy', uptimeSec: 1, requestsServed: 0, wsClients: 0 }),
  });

  const [s1, s2, s3] = await Promise.all([platform.getStatus(), platform.getStatus(), platform.getStatus()]);
  assert.equal(s1.memoryEntries, 2);
  assert.equal(s2.memoryEntries, 2);
  assert.equal(s3.memoryEntries, 2);
});

