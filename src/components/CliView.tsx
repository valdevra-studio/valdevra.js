import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileCode2, Terminal } from 'lucide-react';
import {
  buildZipArchive,
  defineConfig,
  generateAgentScaffold,
  generateAiToolScaffold,
  generateDeployBundle,
  generateEvalScaffold,
  generateFormScaffold,
  generateI18nScaffold,
  generateModuleScaffold,
  generateProjectFiles,
  generateResourceScaffold,
  generateViewScaffold,
  type DeployPlatform,
  type GeneratedProjectFile,
  type RoutingMode,
  type RuntimeTarget,
  type ValdevraPluginConfig,
} from '../valdevra';
import { SelectSheet } from './SelectSheet';

const CLI_COMMAND_RECIPES = [
  { id: 'init', label: 'Init', cmd: 'npx @valdevra/valdevra init . --target edge' },
  { id: 'format', label: 'Format', cmd: 'npx @valdevra/valdevra format --check && npx @valdevra/valdevra format --write' },
  { id: 'lint', label: 'Lint', cmd: 'npx @valdevra/valdevra lint --json' },
  { id: 'build', label: 'Build', cmd: 'npx @valdevra/valdevra build --target client --minify' },
  { id: 'analyze', label: 'Analyze', cmd: 'npx @valdevra/valdevra analyze --json' },
  { id: 'audit', label: 'Audit', cmd: 'npx @valdevra/valdevra audit security --strict && npx @valdevra/valdevra audit a11y --strict && npx @valdevra/valdevra audit seo --strict' },
  { id: 'upgrade', label: 'Upgrade', cmd: 'npx @valdevra/valdevra upgrade --dry-run --json' },
  { id: 'docs', label: 'Docs', cmd: 'npx @valdevra/valdevra docs router' },
  { id: 'preview', label: 'Preview', cmd: 'npx @valdevra/valdevra preview --dir dist --port 4173' },
  { id: 'bench', label: 'Bench', cmd: 'npx @valdevra/valdevra bench --json' },
  { id: 'cache', label: 'Cache', cmd: 'npx @valdevra/valdevra cache stats && npx @valdevra/valdevra cache prune' },
  { id: 'doctor', label: 'Doctor', cmd: 'npx @valdevra/valdevra doctor' },
] as const;

export function CliView() {
  const [appName, setAppName] = useState('valdevra-edge-app');
  const [nameError, setNameError] = useState<string | null>(null);
  const [target, setTarget] = useState<RuntimeTarget>('edge');
  const [routing, setRouting] = useState<RoutingMode>('file-based');
  const [port, setPort] = useState(3000);
  const [portError, setPortError] = useState<string | null>(null);
  const appNameInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);
  const fileCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cliCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (fileCopyTimerRef.current !== null) clearTimeout(fileCopyTimerRef.current);
      if (cliCopyTimerRef.current !== null) clearTimeout(cliCopyTimerRef.current);
      if (downloadTimerRef.current !== null) clearTimeout(downloadTimerRef.current);
    };
  }, []);
  const [plugins, setPlugins] = useState<ValdevraPluginConfig>({
    auth: true,
    cache: true,
    validation: true,
    telemetry: true,
    compression: true,
    realtime: true,
    openapi: true,
    di: true,
  });

  const [includeResourceScaffold, setIncludeResourceScaffold] = useState(true);
  const [scaffoldResource, setScaffoldResource] = useState('Deployment');
  const [includeModuleScaffold, setIncludeModuleScaffold] = useState(true);
  const [includeViewFormScaffold, setIncludeViewFormScaffold] = useState(true);
  const [includeI18nScaffold, setIncludeI18nScaffold] = useState(false);
  const [includeAiScaffold, setIncludeAiScaffold] = useState(true);
  const [aiAgentName, setAiAgentName] = useState('ops-coordinator');
  const [deployPlatform, setDeployPlatform] = useState<DeployPlatform | 'none'>('cloudflare-workers');
  const [deployHealthPath, setDeployHealthPath] = useState<'/api/health' | '/readyz'>('/api/health');
  const [activeCliRecipeId, setActiveCliRecipeId] = useState<string>('lint');
  const [copiedCliCmd, setCopiedCliCmd] = useState(false);

  const resolved = defineConfig({
    appName: appName.trim() || 'valdevra-app',
    target,
    routing,
    port,
    plugins,
  });

  const resourceFiles: GeneratedProjectFile[] = includeResourceScaffold
    ? generateResourceScaffold({
        resourceName: scaffoldResource.trim() || 'Deployment',
        authRequired: plugins.auth,
        fields: [
          { name: 'serviceName', type: 'string', min: 2 },
          { name: 'replicas', type: 'number', min: 1, max: 32 },
          { name: 'region', type: 'enum', enumValues: ['eu-west', 'us-east', 'ap-south'] },
        ],
      }).map((f) => ({
        path: f.path,
        content: f.content,
        language: 'typescript' as const,
      }))
    : [];

  const viewFormFiles: GeneratedProjectFile[] = includeViewFormScaffold
    ? [
        ...generateViewScaffold({ viewName: 'StatusBanner' }),
        ...generateFormScaffold({
          formName: 'WorkspaceSignup',
          fields: [
            { name: 'email', type: 'string', required: true },
            { name: 'seats', type: 'number', required: true, min: 1, max: 100 },
          ],
        }),
      ].map((f) => ({
        path: f.path,
        content: f.content,
        language: 'typescript' as const,
      }))
    : [];

  const i18nFiles: GeneratedProjectFile[] = includeI18nScaffold
    ? generateI18nScaffold({
        catalogName: 'app',
        locales: ['en', 'es'],
      }).map((f) => ({
        path: f.path,
        content: f.content,
        language: 'typescript' as const,
      }))
    : [];

  const aiScaffoldFiles: GeneratedProjectFile[] = includeAiScaffold
    ? [
        ...generateAgentScaffold({
          agentName: aiAgentName.trim() || 'ops-coordinator',
          model: 'openai:gpt-4o-mini',
        }),
        ...generateAiToolScaffold({
          toolName: 'approve-rollout',
          requireApproval: true,
          fields: [
            { name: 'project', type: 'string', min: 2 },
            { name: 'region', type: 'string', min: 2 },
          ],
        }),
        ...generateEvalScaffold({
          evalName: `${aiAgentName.trim() || 'ops-coordinator'}-suite`,
        }),
      ].map((f) => ({
        path: f.path,
        content: f.content,
        language: 'typescript' as const,
      }))
    : [];

  const deployFiles: GeneratedProjectFile[] =
    deployPlatform === 'none'
      ? []
      : generateDeployBundle({ platform: deployPlatform, config: resolved, healthPath: deployHealthPath }).map((f) => ({
          path: f.path,
          content: f.content,
          language: f.language === 'json' ? 'json' : f.language === 'typescript' ? 'typescript' : 'markdown',
        }));

  const moduleFiles: GeneratedProjectFile[] = includeModuleScaffold
    ? generateModuleScaffold({ moduleName: 'telemetry-sync' }).map((f) => ({
        path: f.path,
        content: f.content,
        language: 'typescript' as const,
      }))
    : [];

  const files = generateProjectFiles(resolved, [
    ...resourceFiles,
    ...moduleFiles,
    ...viewFormFiles,
    ...i18nFiles,
    ...aiScaffoldFiles,
    ...deployFiles,
  ]);

  const [selectedFilePath, setSelectedFilePath] = useState<string>('valdevra.config.ts');
  const [copiedFile, setCopiedFile] = useState(false);
  const [downloadedMessage, setDownloadedMessage] = useState<string | null>(null);

  const activeFile = files.find((f) => f.path === selectedFilePath) ?? files[0];
  const activeCliRecipe =
    CLI_COMMAND_RECIPES.find((r) => r.id === activeCliRecipeId) ?? CLI_COMMAND_RECIPES[0];

  const handleTogglePlugin = (key: keyof ValdevraPluginConfig) => {
    setPlugins((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAppNameChange = (value: string) => {
    setAppName(value);
    if (!value.trim()) {
      setNameError('Project name is required to export a starter kit.');
    } else {
      setNameError(null);
    }
  };

  const handleCopyActiveFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      if (!isMountedRef.current) return;
      setCopiedFile(true);
      if (fileCopyTimerRef.current !== null) clearTimeout(fileCopyTimerRef.current);
      fileCopyTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) setCopiedFile(false);
      }, 1800);
    } catch {
      if (isMountedRef.current) setCopiedFile(false);
    }
  };

  const handleCopyCliRecipe = async () => {
    try {
      await navigator.clipboard.writeText(activeCliRecipe.cmd);
      if (!isMountedRef.current) return;
      setCopiedCliCmd(true);
      if (cliCopyTimerRef.current !== null) clearTimeout(cliCopyTimerRef.current);
      cliCopyTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) setCopiedCliCmd(false);
      }, 1800);
    } catch {
      if (isMountedRef.current) setCopiedCliCmd(false);
    }
  };

  const handleDownloadZip = () => {
    if (!appName.trim()) {
      setNameError('Project name is required to export a starter kit.');
      appNameInputRef.current?.focus();
      return;
    }
    const zipBytes = buildZipArchive(files);
    const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${resolved.appName}.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setDownloadedMessage(`Exported ${resolved.appName}.zip (${files.length} files)`);
    if (downloadTimerRef.current !== null) clearTimeout(downloadTimerRef.current);
    downloadTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) setDownloadedMessage(null);
    }, 3500);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
            Zero-Config CLI &amp; Starter Exporter
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Configure full-stack runtime options, preview generated TypeScript modules, and download a typed Valdevra.js Pro starter archive.
          </p>
        </div>

        <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
          <span
            role="status"
            aria-live="polite"
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400"
          >
            {downloadedMessage ? (
              downloadedMessage
            ) : copiedCliCmd ? (
              <span className="sr-only">Copied CLI command: {activeCliRecipe.cmd}</span>
            ) : copiedFile ? (
              <span className="sr-only">Copied file: {activeFile.path}</span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[40px] sm:w-auto dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download Starter (.zip)</span>
          </button>
        </div>
      </div>

      {/* CLI Command Reference Bar */}
      <section
        aria-label="CLI command reference"
        className="mt-5 flex flex-col gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 sm:mt-6 sm:p-4 dark:border-slate-800/90 dark:bg-[#101520]"
      >
        <div
          role="group"
          aria-label="CLI workflow presets"
          className="vwf-scrollbar flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 sm:flex-wrap dark:bg-slate-800"
        >
          {CLI_COMMAND_RECIPES.map((recipe) => (
            <button
              key={recipe.id}
              type="button"
              aria-pressed={activeCliRecipe.id === recipe.id}
              onClick={() => setActiveCliRecipeId(recipe.id)}
              className={`min-h-[40px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:focus-visible:outline-blue-400 ${
                activeCliRecipe.id === recipe.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {recipe.label}
            </button>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:gap-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex min-w-0 items-center gap-2.5">
            <Terminal className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <code className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
              {activeCliRecipe.cmd}
            </code>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCliRecipe()}
            aria-label={`Copy CLI command ${activeCliRecipe.cmd}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            {copiedCliCmd ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy CLI</span>
              </>
            )}
          </button>
        </div>
      </section>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 sm:gap-8 lg:grid-cols-12">
        {/* Left Config Form */}
        <section
          aria-label="Project configuration"
          className="space-y-5 rounded-xl border border-slate-200/90 bg-white p-4 sm:space-y-6 sm:p-6 lg:col-span-4 dark:border-slate-800/90 dark:bg-[#101520]"
        >
          <div>
            <label htmlFor="cli-app-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Project Name
            </label>
            <input
              ref={appNameInputRef}
              id="cli-app-name"
              type="text"
              value={appName}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? 'cli-app-name-error' : undefined}
              onChange={(e) => handleAppNameChange(e.target.value)}
              placeholder="my-valdevra-app"
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:outline-blue-400"
            />
            {nameError && (
              <p id="cli-app-name-error" role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                {nameError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cli-target" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Target
              </label>
              <SelectSheet
                id="cli-target"
                title="Runtime Target"
                subtitle="Select the deployment target for scaffolded files."
                value={target}
                options={[
                  { value: 'edge', label: 'Edge Worker', description: 'Zero-cold-start Web Fetch worker bundle' },
                  { value: 'node', label: 'Node.js', description: 'Long-lived HTTP/2 Node server output' },
                  { value: 'static', label: 'Static SPA', description: 'Prerendered static assets for CDN hosting' },
                ]}
                onChange={(next) => setTarget(next as RuntimeTarget)}
              />
            </div>

            <div>
              <label htmlFor="cli-routing" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Routing
              </label>
              <SelectSheet
                id="cli-routing"
                title="Routing Mode"
                subtitle="Choose how routes are registered in the generated app."
                value={routing}
                options={[
                  { value: 'file-based', label: 'File-based', description: 'Automatic route discovery from src/routes/' },
                  { value: 'declarative', label: 'Declarative', description: 'Explicit route table with defineRoute()' },
                ]}
                onChange={(next) => setRouting(next as RoutingMode)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="cli-port" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Development Port
            </label>
            <input
              id="cli-port"
              type="number"
              min={1024}
              max={65535}
              value={port}
              aria-invalid={Boolean(portError)}
              aria-describedby={portError ? 'cli-port-error' : undefined}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (!Number.isFinite(raw)) return;
                const next = Math.trunc(raw);
                setPort(next);
                if (next < 1024 || next > 65535) {
                  setPortError('Port must be between 1024 and 65535 (clamped on export).');
                } else {
                  setPortError(null);
                }
              }}
              onBlur={() => {
                const clamped = Math.min(65535, Math.max(1024, Math.trunc(Number(port) || 3000)));
                setPort(clamped);
                setPortError(null);
              }}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
            />
            {portError && (
              <p id="cli-port-error" role="alert" className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
                {portError}
              </p>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Pro Plugins</p>
            <div className="mt-2.5 divide-y divide-slate-200/80 overflow-hidden rounded-lg border border-slate-200/90 dark:divide-slate-800/80 dark:border-slate-800/90">
              {(
                [
                  ['auth', 'Bearer Auth & Route Guards'],
                  ['realtime', 'WebSocket Pub-Sub Channels'],
                  ['openapi', 'OpenAPI 3.1 & Typed SDK'],
                  ['di', 'DI Service Container'],
                  ['cache', 'SWR Query Cache Client'],
                  ['validation', 'Zero-Dep Schema Validation'],
                  ['telemetry', 'Execution Timing Traces'],
                  ['compression', 'Asset & Bundle Compression'],
                ] as Array<[keyof ValdevraPluginConfig, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex min-h-[44px] cursor-pointer items-center justify-between px-3 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:min-h-0 sm:py-2 dark:text-slate-200 dark:hover:bg-slate-800/40"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={plugins[key]}
                    onChange={() => handleTogglePlugin(key)}
                    className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs font-semibold text-slate-700 sm:min-h-0 dark:text-slate-300">
              <span>Include Resource CRUD Scaffold</span>
              <input
                type="checkbox"
                checked={includeResourceScaffold}
                onChange={(e) => setIncludeResourceScaffold(e.target.checked)}
                className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
              />
            </label>
            {includeResourceScaffold && (
              <div className="mt-2">
                <label htmlFor="cli-resource-name" className="block text-xs text-slate-500 dark:text-slate-400">
                  Scaffold Resource Name
                </label>
                <input
                  id="cli-resource-name"
                  type="text"
                  value={scaffoldResource}
                  onChange={(e) => setScaffoldResource(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                />
              </div>
            )}
          </div>

          <div className="space-y-1 border-t border-slate-200 pt-4 sm:space-y-3 dark:border-slate-800">
            <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs font-semibold text-slate-700 sm:min-h-0 dark:text-slate-300">
              <span>Include DI Module Scaffold</span>
              <input
                type="checkbox"
                checked={includeModuleScaffold}
                onChange={(e) => setIncludeModuleScaffold(e.target.checked)}
                className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
              />
            </label>
            <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs font-semibold text-slate-700 sm:min-h-0 dark:text-slate-300">
              <span>Include Native View &amp; Form Scaffold</span>
              <input
                type="checkbox"
                checked={includeViewFormScaffold}
                onChange={(e) => setIncludeViewFormScaffold(e.target.checked)}
                className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
              />
            </label>
            <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs font-semibold text-slate-700 sm:min-h-0 dark:text-slate-300">
              <span>Include i18n Locale Catalog (en / es)</span>
              <input
                type="checkbox"
                checked={includeI18nScaffold}
                onChange={(e) => setIncludeI18nScaffold(e.target.checked)}
                className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
              />
            </label>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs font-semibold text-slate-700 sm:min-h-0 dark:text-slate-300">
              <span>Include AI Agent &amp; Eval Scaffold</span>
              <input
                type="checkbox"
                checked={includeAiScaffold}
                onChange={(e) => setIncludeAiScaffold(e.target.checked)}
                className="h-4 w-4 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
              />
            </label>
            {includeAiScaffold && (
              <div className="mt-2">
                <label htmlFor="cli-ai-agent-name" className="block text-xs text-slate-500 dark:text-slate-400">
                  AI Agent Name
                </label>
                <input
                  id="cli-ai-agent-name"
                  type="text"
                  value={aiAgentName}
                  onChange={(e) => setAiAgentName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:focus-visible:outline-blue-400"
                />
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <label htmlFor="cli-deploy-platform" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Edge / Cloud Deployer Manifest
            </label>
            <SelectSheet
              id="cli-deploy-platform"
              title="Deployer Manifest"
              subtitle="Choose platform deployment configuration files to include."
              searchPlaceholder="Filter platforms..."
              value={deployPlatform}
              size="compact"
              options={[
                { value: 'cloudflare-workers', label: 'Cloudflare Workers', meta: 'wrangler.toml' },
                { value: 'vercel-edge', label: 'Vercel Edge', meta: 'vercel.json' },
                { value: 'deno-deploy', label: 'Deno Deploy', meta: 'deno.json' },
                { value: 'fly-io', label: 'Fly.io', description: 'Dockerfile + .dockerignore', meta: 'fly.toml' },
                { value: 'docker-node', label: 'Docker Node.js', description: 'Container image build', meta: 'Dockerfile' },
                { value: 'none', label: 'None', description: 'Omit deployment manifests' },
              ]}
              onChange={(next) => setDeployPlatform(next as DeployPlatform | 'none')}
            />
            {(deployPlatform === 'fly-io' || deployPlatform === 'docker-node') && (
              <div className="mt-3">
                <label htmlFor="cli-health-path" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Container Readiness Probe Path
                </label>
                <SelectSheet
                  id="cli-health-path"
                  title="Readiness Probe Path"
                  subtitle="Endpoint queried by orchestrators before routing traffic."
                  value={deployHealthPath}
                  mono
                  size="compact"
                  options={[
                    { value: '/api/health', label: '/api/health', description: 'JSON liveness probe' },
                    { value: '/readyz', label: '/readyz', description: '503 drain-aware readiness probe' },
                  ]}
                  onChange={(next) => setDeployHealthPath(next as '/api/health' | '/readyz')}
                />
              </div>
            )}
          </div>
        </section>

        {/* Right File Tree & Preview */}
        <section
          aria-label="Generated project files"
          className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200/90 bg-white md:h-[700px] md:grid-cols-12 lg:sticky lg:top-20 lg:col-span-8 dark:border-slate-800/90 dark:bg-[#101520]"
        >
          <div className="vwf-scrollbar max-h-60 overflow-y-auto border-b border-slate-200/90 p-3.5 sm:p-4 md:col-span-5 md:h-full md:max-h-none md:border-r md:border-b-0 dark:border-slate-800/90">
            <p className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
              Generated Files ({files.length})
            </p>
            <ul className="mt-2.5 space-y-0.5 sm:mt-3">
              {files.map((file) => {
                const isSelected = file.path === activeFile.path;
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => setSelectedFilePath(file.path)}
                      className={`flex min-h-[40px] w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:focus-visible:outline-blue-400 ${
                        isSelected
                          ? 'bg-slate-100 font-semibold text-blue-700 dark:bg-slate-800/90 dark:text-blue-300'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/50 dark:hover:text-slate-100'
                      }`}
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                      <span className="truncate">{file.path}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex h-[340px] min-h-0 flex-col bg-[#0b0f17] text-slate-100 md:col-span-7 md:h-full">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-4 py-2 sm:py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="truncate font-mono text-xs font-medium text-slate-100">{activeFile.path}</span>
                <span className="hidden font-mono text-[11px] text-slate-400 tabular-nums sm:inline">
                  {activeFile.content.split('\n').length} lines
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyActiveFile()}
                aria-label={`Copy ${activeFile.path}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 sm:min-h-0"
              >
                {copiedFile ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy File</span>
                  </>
                )}
              </button>
            </div>
            <div className="vwf-scrollbar flex min-h-0 flex-1 overflow-auto bg-[#0b0f17]">
              <div
                aria-hidden="true"
                className="hidden select-none border-r border-slate-800/70 bg-[#090c12] px-3 py-4 text-right font-mono text-xs leading-relaxed text-slate-600 tabular-nums sm:block"
              >
                {activeFile.content.split('\n').map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
              <pre className="min-w-0 flex-1 p-4 font-mono text-xs leading-relaxed text-slate-200">
                <code>{activeFile.content}</code>
              </pre>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
