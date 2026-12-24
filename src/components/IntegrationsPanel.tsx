import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, KeyRound, RefreshCw, Send, ShieldCheck, Trash2 } from 'lucide-react';

type IntegrationEnv = 'development' | 'testing' | 'staging' | 'production';

interface CredentialStatus {
  key: string;
  label: string;
  required: boolean;
  configured: boolean;
  version: number;
  maskedPreview: string;
  updatedAt: string | null;
  rotatedAt: string | null;
  revoked: boolean;
}

interface IntegrationItem {
  id: string;
  name: string;
  category: string;
  provider: string;
  description: string;
  projectId: string;
  environment: IntegrationEnv;
  enabled: boolean;
  configured: boolean;
  status: 'disabled' | 'unconfigured' | 'ready' | 'error';
  endpoint: string | null;
  permissions: string[];
  credentials: CredentialStatus[];
  lastTest: {
    ok: boolean;
    latencyMs?: number;
    message: string;
    checkedAt: string;
  } | null;
  updatedAt: string | null;
}

interface VaultStats {
  secretCount: number;
  provider: string;
  registeredIntegrations: number;
  configuredScopes: number;
}

const ENV_OPTIONS: readonly IntegrationEnv[] = [
  'development',
  'testing',
  'staging',
  'production',
];

const STATUS_STYLES: Record<IntegrationItem['status'], string> = {
  ready: 'text-emerald-700 dark:text-emerald-400',
  disabled: 'text-slate-500 dark:text-slate-400',
  unconfigured: 'text-amber-700 dark:text-amber-400',
  error: 'text-red-700 dark:text-red-400',
};

export function IntegrationsPanel() {
  const [environment, setEnvironment] = useState<IntegrationEnv>('development');
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [vault, setVault] = useState<VaultStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [endpointDraft, setEndpointDraft] = useState('');
  const [credentialDrafts, setCredentialDrafts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [proxyOpen, setProxyOpen] = useState(false);
  const [proxyIntegrationId, setProxyIntegrationId] = useState('api:external');
  const [proxyUrl, setProxyUrl] = useState('');
  const [proxyMethod, setProxyMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  const [proxyAuthType, setProxyAuthType] = useState<'none' | 'bearer' | 'api-key' | 'oauth' | 'custom-header'>('none');
  const [proxyCredentialKey, setProxyCredentialKey] = useState('');
  const [proxyBusy, setProxyBusy] = useState(false);
  const [proxyError, setProxyError] = useState<string | null>(null);
  const [proxyResult, setProxyResult] = useState<string | null>(null);

  const loadIntegrations = useCallback(async (env: IntegrationEnv) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/valdevra/integrations?environment=${encodeURIComponent(env)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        ok: boolean;
        integrations?: IntegrationItem[];
        vault?: VaultStats;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setItems(data.integrations ?? []);
      setVault(data.vault ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load integrations');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedId(null);
    setCredentialDrafts({});
    setEndpointDraft('');
    setNotice(null);
    void loadIntegrations(environment);
  }, [environment, loadIntegrations]);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  const openEditor = (item: IntegrationItem) => {
    setSelectedId(item.id);
    setEndpointDraft(item.endpoint ?? '');
    setCredentialDrafts({});
    setNotice(null);
    setError(null);
  };

  const replaceItem = (updated: IntegrationItem) => {
    setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
  };

  const postAction = async (
    path: string,
    body: Record<string, unknown>,
    successMsg: string
  ) => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        ok: boolean;
        integration?: IntegrationItem;
        result?: { ok: boolean; message: string; latencyMs?: number };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Operation failed (${res.status})`);
      }
      if (data.integration) {
        replaceItem(data.integration);
      }
      setNotice(data.result ? data.result.message : successMsg);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = async (isRotate: boolean) => {
    if (!selected) return;
    const credentials: Record<string, string> = {};
    for (const [k, val] of Object.entries(credentialDrafts)) {
      if (val.trim()) credentials[k] = val.trim();
    }
    const ok = isRotate
      ? await postAction(
          '/api/valdevra/integrations/rotate',
          {
            integrationId: selected.id,
            environment,
            credentials,
          },
          `Rotated credentials for ${selected.name} (${environment}).`
        )
      : await postAction(
          '/api/valdevra/integrations/configure',
          {
            integrationId: selected.id,
            environment,
            enabled: true,
            endpoint: endpointDraft.trim() || null,
            ...(Object.keys(credentials).length > 0 ? { credentials } : {}),
          },
          `Saved ${selected.name} configuration for ${environment}.`
        );
    if (ok) {
      // Immediately clear plaintext inputs from client memory
      setCredentialDrafts({});
      void loadIntegrations(environment);
    }
  };

  const handleToggle = async (item: IntegrationItem) => {
    await postAction(
      '/api/valdevra/integrations/toggle',
      {
        integrationId: item.id,
        environment,
        enabled: !item.enabled,
      },
      `${item.name} ${item.enabled ? 'disabled' : 'enabled'} for ${environment}.`
    );
  };

  const handleTest = async (item: IntegrationItem) => {
    await postAction(
      '/api/valdevra/integrations/test',
      {
        integrationId: item.id,
        environment,
      },
      `Tested ${item.name} (${environment}).`
    );
  };

  const handleRevoke = async (item: IntegrationItem) => {
    const ok = await postAction(
      '/api/valdevra/integrations/revoke',
      {
        integrationId: item.id,
        environment,
      },
      `Revoked credentials for ${item.name} (${environment}).`
    );
    if (ok) {
      setCredentialDrafts({});
      void loadIntegrations(environment);
    }
  };

  const handleProxySend = async () => {
    const trimmedUrl = proxyUrl.trim();
    if (!trimmedUrl) {
      setProxyError('Enter an HTTPS URL to test.');
      return;
    }
    setProxyBusy(true);
    setProxyError(null);
    setProxyResult(null);
    try {
      const payload: Record<string, unknown> = {
        integrationId: proxyIntegrationId,
        environment,
        url: trimmedUrl,
        method: proxyMethod,
        authType: proxyAuthType,
      };
      if (proxyAuthType !== 'none' && proxyCredentialKey.trim()) {
        payload.credentialKey = proxyCredentialKey.trim();
      }
      const res = await fetch('/api/valdevra/integrations/api-proxy', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok: boolean;
        response?: unknown;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setProxyResult(JSON.stringify(data.response, null, 2));
    } catch (err) {
      setProxyError(err instanceof Error ? err.message : 'External API call failed');
    } finally {
      setProxyBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Integration Credentials
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Zero third-party env vars required. Secrets are AES-256-GCM encrypted server-side and never persisted in browser storage.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="integration-env-select" className="sr-only">
            Target environment
          </label>
          <select
            id="integration-env-select"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as IntegrationEnv)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:outline-blue-400"
          >
            {ENV_OPTIONS.map((env) => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadIntegrations(environment)}
            disabled={loading}
            aria-label="Refresh integrations"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {vault && (
        <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
          <div className="px-3 py-2">
            <span className="text-slate-500 dark:text-slate-400">Vault</span>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{vault.provider}</p>
          </div>
          <div className="px-3 py-2">
            <span className="text-slate-500 dark:text-slate-400">Registered</span>
            <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {vault.registeredIntegrations}
            </p>
          </div>
          <div className="px-3 py-2">
            <span className="text-slate-500 dark:text-slate-400">Stored Secrets</span>
            <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {vault.secretCount}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}

      {selected && (
        <section
          aria-label={`Configure ${selected.name}`}
          className="space-y-3 rounded-lg border border-blue-200 bg-slate-50 p-3.5 dark:border-blue-900/60 dark:bg-slate-950"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {selected.name} · {environment}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">{selected.description}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setCredentialDrafts({});
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Close
            </button>
          </div>

          <div>
            <label
              htmlFor="integration-endpoint-input"
              className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
            >
              Provider Endpoint
            </label>
            <input
              id="integration-endpoint-input"
              type="url"
              value={endpointDraft}
              onChange={(e) => setEndpointDraft(e.target.value)}
              placeholder="https://api.example.com"
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {selected.credentials.map((cred) => (
            <div key={cred.key}>
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor={`cred-${selected.id}-${cred.key}`}
                  className="font-medium text-slate-700 dark:text-slate-300"
                >
                  {cred.label}
                  {cred.required ? ' *' : ''}
                </label>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {cred.configured ? `${cred.maskedPreview} (v${cred.version})` : 'Not set'}
                </span>
              </div>
              <input
                id={`cred-${selected.id}-${cred.key}`}
                type="password"
                autoComplete="off"
                value={credentialDrafts[cred.key] ?? ''}
                onChange={(e) =>
                  setCredentialDrafts((prev) => ({ ...prev, [cred.key]: e.target.value }))
                }
                placeholder={cred.configured ? 'Enter new value to update or rotate' : 'Enter credential'}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSave(false)}
              className="inline-flex items-center gap-1 rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <KeyRound className="h-3 w-3" aria-hidden="true" />
              <span>Save</span>
            </button>
            <button
              type="button"
              disabled={submitting || !Object.values(credentialDrafts).some((v) => v.trim())}
              onClick={() => void handleSave(true)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Rotate
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleTest(selected)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              <span>Test</span>
            </button>
            <button
              type="button"
              disabled={submitting || !selected.credentials.some((c) => c.configured)}
              onClick={() => void handleRevoke(selected)}
              className="inline-flex items-center gap-1 rounded border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Revoke</span>
            </button>
          </div>
        </section>
      )}

      <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2.5 text-xs dark:bg-[#101520]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-medium text-slate-900 dark:text-slate-100">{item.name}</span>
                <span className="whitespace-nowrap font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                  {item.category}
                </span>
                <span className={`whitespace-nowrap font-mono text-[11px] font-medium ${STATUS_STYLES[item.status]}`}>
                  {item.status}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {item.lastTest
                  ? item.lastTest.message
                  : item.credentials.some((c) => c.configured)
                  ? item.credentials
                      .filter((c) => c.configured)
                      .map((c) => `${c.key}: ${c.maskedPreview}`)
                      .join(' · ')
                  : item.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => openEditor(item)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Configure
              </button>
              <button
                type="button"
                onClick={() => void handleToggle(item)}
                disabled={submitting || (!item.enabled && !item.configured)}
                title={
                  !item.enabled && !item.configured
                    ? 'Configure required credentials first'
                    : undefined
                }
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {item.enabled ? 'Disable' : 'Enable'}
              </button>
            </div>
          </div>
        ))}
        {!loading && items.length === 0 && (
          <p className="px-3 py-4 text-xs text-slate-500 dark:text-slate-400">
            No integrations registered for {environment}.
          </p>
        )}
      </div>

      {/* Collapsible Interactive External API Proxy Tester */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
        <button
          type="button"
          aria-expanded={proxyOpen}
          onClick={() => setProxyOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700 dark:text-slate-200 dark:hover:bg-slate-900 dark:focus-visible:outline-blue-400"
        >
          <span>Interactive API Proxy Tester</span>
          {proxyOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          )}
        </button>

        {proxyOpen && (
          <div className="space-y-2.5 border-t border-slate-200 p-3 text-xs dark:border-slate-800">
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Send an SSRF-guarded HTTPS request via server-side vault credentials for <span className="font-mono">{environment}</span>. Responses are redacted automatically.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="proxy-integration-select" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Integration
                </label>
                <select
                  id="proxy-integration-select"
                  value={proxyIntegrationId}
                  onChange={(e) => setProxyIntegrationId(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="proxy-method-select" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Method &amp; Auth
                </label>
                <div className="mt-1 flex gap-1.5">
                  <select
                    id="proxy-method-select"
                    value={proxyMethod}
                    onChange={(e) => setProxyMethod(e.target.value as typeof proxyMethod)}
                    className="w-20 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="PATCH">PATCH</option>
                    <option value="DELETE">DELETE</option>
                  </select>
                  <select
                    aria-label="Authentication mode"
                    value={proxyAuthType}
                    onChange={(e) => setProxyAuthType(e.target.value as typeof proxyAuthType)}
                    className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="none">none</option>
                    <option value="bearer">bearer</option>
                    <option value="api-key">api-key</option>
                    <option value="oauth">oauth</option>
                    <option value="custom-header">custom-header</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="proxy-url-input" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Target HTTPS URL
              </label>
              <input
                id="proxy-url-input"
                type="url"
                value={proxyUrl}
                onChange={(e) => setProxyUrl(e.target.value)}
                placeholder="https://api.example.com/v1/health"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            {proxyAuthType !== 'none' && (
              <div>
                <label htmlFor="proxy-cred-key-input" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Vault Credential Key
                </label>
                <input
                  id="proxy-cred-key-input"
                  type="text"
                  value={proxyCredentialKey}
                  onChange={(e) => setProxyCredentialKey(e.target.value)}
                  placeholder="apiKey"
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <button
              type="button"
              disabled={proxyBusy}
              onClick={() => void handleProxySend()}
              className="inline-flex items-center gap-1.5 rounded bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              <span>{proxyBusy ? 'Sending...' : 'Send Request'}</span>
            </button>

            {proxyError && (
              <div
                role="alert"
                className="rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                {proxyError}
              </div>
            )}
            {proxyResult && (
              <pre className="vwf-scrollbar max-h-40 overflow-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                {proxyResult}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
