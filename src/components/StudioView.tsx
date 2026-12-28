import { type KeyboardEvent, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Check, Copy, Moon, Play, RotateCcw, Sun } from 'lucide-react';
import {
  executeValdevraSnippet,
  STUDIO_PRESETS,
  type SandboxExecutionResult,
} from '../valdevra/sandbox';
import { createStore, computed, signal } from '../valdevra';
import { SelectSheet } from './SelectSheet';

const RuntimeInspectorPanel = lazy(() =>
  import('./RuntimeInspectorPanel').then((m) => ({ default: m.RuntimeInspectorPanel }))
);
const AiAgentInspectorPanel = lazy(() =>
  import('./AiAgentInspectorPanel').then((m) => ({ default: m.AiAgentInspectorPanel }))
);
const IntegrationsPanel = lazy(() =>
  import('./IntegrationsPanel').then((m) => ({ default: m.IntegrationsPanel }))
);
const AnalyticsPanel = lazy(() =>
  import('./AnalyticsPanel').then((m) => ({ default: m.AnalyticsPanel }))
);

interface StudioViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

const INSPECTOR_TABS = ['output', 'signals', 'preview', 'runtime', 'ai', 'integrations', 'analytics'] as const;
type InspectorTab = (typeof INSPECTOR_TABS)[number];

export function StudioView({ isDark, onToggleTheme }: StudioViewProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(STUDIO_PRESETS[0].id);
  const [code, setCode] = useState<string>(STUDIO_PRESETS[0].code);
  const [activeTab, setActiveTab] = useState<InspectorTab>('output');
  const inspectorTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SandboxExecutionResult | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [editorScrollTop, setEditorScrollTop] = useState(0);

  const handleInspectorTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (currentIndex + 1) % INSPECTOR_TABS.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex - 1 + INSPECTOR_TABS.length) % INSPECTOR_TABS.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = INSPECTOR_TABS.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    inspectorTabRefs.current[nextIndex]?.focus();
    setActiveTab(INSPECTOR_TABS[nextIndex]);
  };

  // Live Interactive Preview Demo powered by real valdevra store + signals
  const [previewStore] = useState(() =>
    createStore({
      name: 'studio-demo-cart',
      initialState: { licenses: 2, credit: 0 },
      actions: {
        addLicense: (s) => ({ licenses: s.licenses + 1 }),
        applyPromo: (s) => ({ credit: s.credit + 15 }),
      },
    })
  );
  const [taxSignal] = useState(() => signal(8, { name: 'preview.taxPct' }));
  const [previewState, setPreviewState] = useState(() => previewStore.peek());
  const [cartSignal] = useState(() => signal(previewStore.peek(), { name: 'preview.cart' }));
  const [totalSignal] = useState(() =>
    computed(
      () => {
        const cart = cartSignal.get();
        const sub = cart.licenses * 49;
        const disc = Math.max(0, sub - cart.credit);
        return Number((disc * (1 + taxSignal.get() / 100)).toFixed(2));
      },
      { name: 'preview.total' }
    )
  );
  const [taxPct, setTaxPct] = useState(() => taxSignal.peek());
  const [totalComputed, setTotalComputed] = useState(() => totalSignal.peek());
  const isMountedRef = useRef(true);
  const runSeqRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubStore = previewStore.subscribe((next) => {
      cartSignal.set(next);
      setPreviewState(next);
    });
    const unsubTax = taxSignal.subscribe((next) => setTaxPct(next));
    const unsubTotal = totalSignal.subscribe((next) => setTotalComputed(next));
    return () => {
      unsubStore();
      unsubTax();
      unsubTotal();
    };
  }, [previewStore, cartSignal, taxSignal, totalSignal]);

  const subtotal = previewState.licenses * 49;
  const discounted = Math.max(0, subtotal - previewState.credit);

  const currentPreset = STUDIO_PRESETS.find((p) => p.id === selectedPresetId) ?? STUDIO_PRESETS[0];

  const executeSource = async (sourceToRun: string) => {
    const seq = ++runSeqRef.current;
    setRunning(true);
    try {
      const res = await executeValdevraSnippet(sourceToRun);
      if (!isMountedRef.current || seq !== runSeqRef.current) return;
      setResult(res);
    } finally {
      if (isMountedRef.current && seq === runSeqRef.current) {
        setRunning(false);
      }
    }
  };

  const handleRun = async (sourceToRun = code) => {
    await executeSource(sourceToRun);
  };

  useEffect(() => {
    isMountedRef.current = true;
    void executeSource(STUDIO_PRESETS[0].code);
    return () => {
      isMountedRef.current = false;
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleSelectPreset = async (presetId: string) => {
    const found = STUDIO_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedPresetId(found.id);
    setCode(found.code);
    await handleRun(found.code);
  };

  const handleResetCode = async () => {
    setCode(currentPreset.code);
    await handleRun(currentPreset.code);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      if (!isMountedRef.current) return;
      setCopiedCode(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) setCopiedCode(false);
      }, 1800);
    } catch {
      if (isMountedRef.current) setCopiedCode(false);
    }
  };

  const codeLineCount = Math.max(1, code.split('\n').length);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Studio Workspace Header & Controls */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:pb-6 lg:flex-row lg:items-center dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-slate-50">
            Valdevra.js Pro Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Edit and execute live TypeScript modules against the in-browser valdevra runtime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 lg:shrink-0 lg:flex-nowrap">
          <label htmlFor="studio-preset-select" className="sr-only">
            Select code preset
          </label>
          <div className="w-full lg:w-[230px]">
            <SelectSheet
              id="studio-preset-select"
              title="Code Presets"
              subtitle="Choose a live TypeScript module to load in Studio."
              searchPlaceholder="Filter presets..."
              searchable
              value={selectedPresetId}
              displayValue={currentPreset.title}
              options={STUDIO_PRESETS.map((preset) => ({
                value: preset.id,
                label: preset.title,
                description: preset.subtitle,
                meta: preset.filename,
              }))}
              onChange={(next) => void handleSelectPreset(next)}
            />
          </div>

          <button
            type="button"
            onClick={() => void handleResetCode()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:px-3.5 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:flex-initial dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{running ? 'Running...' : 'Run Runtime'}</span>
          </button>
        </div>
      </div>

      {/* Split Editor + Live Inspector */}
      <div className="mt-5 grid grid-cols-1 gap-5 sm:mt-6 sm:gap-6 lg:grid-cols-12">
        {/* Code Editor Pane */}
        <section
          aria-label="Framework code editor"
          className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0b0f17] ${
            activeTab === 'analytics' ? 'lg:col-span-6 lg:h-[700px]' : 'lg:col-span-7 lg:h-[528px]'
          }`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-4 py-2 text-xs text-slate-400 sm:py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="truncate font-mono font-medium text-slate-100">{currentPreset.filename}</span>
              <span aria-hidden="true" className="hidden text-slate-600 sm:inline">·</span>
              <span className="hidden truncate sm:inline">{currentPreset.subtitle}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {codeLineCount} lines
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                aria-label="Copy editor TypeScript source"
                className="inline-flex min-h-[36px] items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 sm:min-h-0 sm:px-2"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
          <label htmlFor="studio-code-editor" className="sr-only">
            Valdevra.js TypeScript source code
          </label>
          <div className="flex h-[280px] min-h-0 overflow-hidden bg-[#0b0f17] sm:h-[360px] lg:h-auto lg:flex-1">
            <div
              aria-hidden="true"
              className="hidden select-none overflow-hidden border-r border-slate-800/70 bg-[#090c12] px-3 py-4 text-right font-mono text-xs leading-relaxed text-slate-600 tabular-nums sm:block sm:text-sm"
            >
              <div style={{ transform: `translateY(-${editorScrollTop}px)` }}>
                {Array.from({ length: codeLineCount }, (_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
            </div>
            <textarea
              id="studio-code-editor"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onScroll={(e) => setEditorScrollTop(e.currentTarget.scrollTop)}
              spellCheck={false}
              wrap="off"
              rows={12}
              className="vwf-scrollbar h-full min-h-0 w-full flex-1 resize-none overflow-x-auto whitespace-pre bg-[#0b0f17] p-3.5 pb-6 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:p-4 sm:pb-6 sm:text-sm"
            />
          </div>
        </section>

        {/* Runtime Inspector Pane */}
        <section
          aria-label="Runtime execution inspector"
          className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:border-slate-800/90 dark:bg-[#101520] ${
            activeTab === 'analytics' ? 'lg:col-span-6 lg:h-[700px]' : 'lg:col-span-5 lg:h-[528px]'
          }`}
        >
          {/* Segmented Tabs */}
          <div className="flex shrink-0 items-center border-b border-slate-200/90 px-2.5 py-2 sm:px-3 sm:py-2 dark:border-slate-800/90">
            <div
              role="tablist"
              aria-label="Inspector views"
              aria-orientation="horizontal"
              className="vwf-scrollbar flex min-w-0 flex-1 flex-wrap items-center gap-0.5 rounded-lg bg-slate-100 p-1 lg:flex-nowrap lg:overflow-x-auto dark:bg-slate-800/80"
            >
              <button
                ref={(element) => {
                  inspectorTabRefs.current[0] = element;
                }}
                type="button"
                id="inspector-tab-output"
                role="tab"
                aria-selected={activeTab === 'output'}
                aria-controls="inspector-panel-output"
                tabIndex={activeTab === 'output' ? 0 : -1}
                onClick={() => setActiveTab('output')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 0)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'output'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Output
              </button>
              <button
                ref={(element) => {
                  inspectorTabRefs.current[1] = element;
                }}
                type="button"
                id="inspector-tab-signals"
                role="tab"
                aria-selected={activeTab === 'signals'}
                aria-controls="inspector-panel-signals"
                tabIndex={activeTab === 'signals' ? 0 : -1}
                onClick={() => setActiveTab('signals')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 1)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'signals'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Signals ({result?.signals.length ?? 0})
              </button>
              <button
                ref={(element) => {
                  inspectorTabRefs.current[2] = element;
                }}
                type="button"
                id="inspector-tab-preview"
                role="tab"
                aria-selected={activeTab === 'preview'}
                aria-controls="inspector-panel-preview"
                tabIndex={activeTab === 'preview' ? 0 : -1}
                onClick={() => setActiveTab('preview')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 2)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'preview'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Live App
              </button>
              <button
                ref={(element) => {
                  inspectorTabRefs.current[3] = element;
                }}
                type="button"
                id="inspector-tab-runtime"
                role="tab"
                aria-selected={activeTab === 'runtime'}
                aria-controls="inspector-panel-runtime"
                tabIndex={activeTab === 'runtime' ? 0 : -1}
                onClick={() => setActiveTab('runtime')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 3)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'runtime'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Runtime
              </button>
              <button
                ref={(element) => {
                  inspectorTabRefs.current[4] = element;
                }}
                type="button"
                id="inspector-tab-ai"
                role="tab"
                aria-selected={activeTab === 'ai'}
                aria-controls="inspector-panel-ai"
                tabIndex={activeTab === 'ai' ? 0 : -1}
                onClick={() => setActiveTab('ai')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 4)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'ai'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                AI Agents
              </button>
              <button
                ref={(element) => {
                  inspectorTabRefs.current[5] = element;
                }}
                type="button"
                id="inspector-tab-integrations"
                role="tab"
                aria-selected={activeTab === 'integrations'}
                aria-controls="inspector-panel-integrations"
                tabIndex={activeTab === 'integrations' ? 0 : -1}
                onClick={() => setActiveTab('integrations')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 5)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'integrations'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Integrations
              </button>
              <button
                ref={(element) => {
                  inspectorTabRefs.current[6] = element;
                }}
                type="button"
                id="inspector-tab-analytics"
                role="tab"
                aria-selected={activeTab === 'analytics'}
                aria-controls="inspector-panel-analytics"
                tabIndex={activeTab === 'analytics' ? 0 : -1}
                onClick={() => setActiveTab('analytics')}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, 6)}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-1.5 sm:py-1 dark:focus-visible:outline-blue-400 ${
                  activeTab === 'analytics'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                PRO Analytics
              </button>
            </div>
          </div>

          <div
            id="inspector-panel-output"
            role="tabpanel"
            aria-labelledby="inspector-tab-output"
            tabIndex={0}
            hidden={activeTab !== 'output'}
            className="flex-1 overflow-auto p-4"
          >
            {activeTab === 'output' && (
              <div className="space-y-4">
                {!result ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Click Run Runtime to execute the module.
                  </p>
                ) : !result.ok ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                  >
                    <p className="font-semibold">Runtime Error</p>
                    <p className="mt-1 font-mono text-xs">{result.error}</p>
                  </div>
                ) : (
                  <>
                    <div>
                      <div
                        role="status"
                        aria-live="polite"
                        className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400"
                      >
                        <span>Execution Status</span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          Success · {result.durationMs} ms
                        </span>
                      </div>
                    </div>

                    <div>
                      <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Console Output ({result.logs.length})
                      </h2>
                      {result.logs.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          No console logs emitted.
                        </p>
                      ) : (
                        <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                          {result.logs.join('\n')}
                        </pre>
                      )}
                    </div>

                    <div>
                      <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Return Payload
                      </h2>
                      <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                        {JSON.stringify(result.returnValue, null, 2)}
                      </pre>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div
            id="inspector-panel-signals"
            role="tabpanel"
            aria-labelledby="inspector-tab-signals"
            tabIndex={0}
            hidden={activeTab !== 'signals'}
            className="flex-1 overflow-auto p-4"
          >
            {activeTab === 'signals' && (
              <div>
                {!result || result.signals.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No signals were registered in the latest run. Use signal() or computed() in your snippet to inspect live reactive nodes.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table aria-label="Sandbox registered signals" className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th scope="col" className="py-2 pr-3 font-medium">Node</th>
                          <th scope="col" className="py-2 pr-3 font-medium">Kind</th>
                          <th scope="col" className="py-2 pr-3 font-medium">Value</th>
                          <th scope="col" className="py-2 text-right font-medium">Updates</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {result.signals.map((sig) => (
                          <tr key={sig.id}>
                            <td className="py-2.5 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                              {sig.name}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                              {sig.kind}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-slate-700 dark:text-slate-300">
                              {JSON.stringify(sig.value)}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {sig.updates}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div
            id="inspector-panel-preview"
            role="tabpanel"
            aria-labelledby="inspector-tab-preview"
            tabIndex={0}
            hidden={activeTab !== 'preview'}
            className="flex-1 overflow-auto p-4"
          >
            {activeTab === 'preview' && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Live Reactive Store Preview
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Driven directly by createStore() with undo/redo time-travel and computed() tax calculation.
                  </p>
                </div>

                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
                  <div className="min-w-0 p-2.5 sm:p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Licenses</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 sm:text-lg dark:text-slate-50">
                      {previewState.licenses}
                    </p>
                  </div>
                  <div className="min-w-0 p-2.5 sm:p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Credit</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 sm:text-lg dark:text-slate-50">
                      ${previewState.credit}
                    </p>
                  </div>
                  <div className="min-w-0 p-2.5 sm:p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Total ({taxPct}%)</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums text-blue-700 sm:text-lg dark:text-blue-400">
                      ${totalComputed}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => previewStore.actions.addLicense()}
                    className="min-h-[40px] rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
                  >
                    Add License ($49)
                  </button>
                  <button
                    type="button"
                    onClick={() => previewStore.actions.applyPromo()}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Apply $15 Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => previewStore.undo()}
                    disabled={!previewStore.canUndo()}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => previewStore.redo()}
                    disabled={!previewStore.canRedo()}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Redo
                  </button>
                  <button
                    type="button"
                    onClick={() => previewStore.reset()}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-3 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                  >
                    Reset
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="preview-tax-range"
                    className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    <span>Tax Rate Signal</span>
                    <span className="font-mono tabular-nums">{taxPct}%</span>
                  </label>
                  <input
                    id="preview-tax-range"
                    type="range"
                    min={0}
                    max={25}
                    value={taxPct}
                    onChange={(e) => taxSignal.set(Number(e.target.value))}
                    className="mt-2 w-full accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400"
                  />
                </div>
              </div>
            )}
          </div>

          <div
            id="inspector-panel-runtime"
            role="tabpanel"
            aria-labelledby="inspector-tab-runtime"
            tabIndex={0}
            hidden={activeTab !== 'runtime'}
            className="flex-1 overflow-auto p-4"
          >
            {activeTab === 'runtime' && (
              <Suspense fallback={<p className="text-xs text-slate-500 dark:text-slate-400">Loading runtime inspector...</p>}>
                <RuntimeInspectorPanel />
              </Suspense>
            )}
          </div>

          <div
            id="inspector-panel-ai"
            role="tabpanel"
            aria-labelledby="inspector-tab-ai"
            tabIndex={0}
            hidden={activeTab !== 'ai'}
            className="flex-1 overflow-auto p-4"
          >
            {activeTab === 'ai' && (
              <Suspense fallback={<p className="text-xs text-slate-500 dark:text-slate-400">Loading AI inspector...</p>}>
                <AiAgentInspectorPanel />
              </Suspense>
            )}
          </div>

          <div
            id="inspector-panel-integrations"
            role="tabpanel"
            aria-labelledby="inspector-tab-integrations"
            tabIndex={0}
            hidden={activeTab !== 'integrations'}
            className="vwf-scrollbar flex-1 min-h-0 overflow-y-auto p-4"
          >
            {activeTab === 'integrations' && (
              <Suspense fallback={<p className="text-xs text-slate-500 dark:text-slate-400">Loading integrations...</p>}>
                <IntegrationsPanel />
              </Suspense>
            )}
          </div>

          <div
            id="inspector-panel-analytics"
            role="tabpanel"
            aria-labelledby="inspector-tab-analytics"
            tabIndex={0}
            hidden={activeTab !== 'analytics'}
            className="vwf-scrollbar flex-1 min-h-0 overflow-y-auto p-4"
          >
            {activeTab === 'analytics' && (
              <Suspense fallback={<p className="text-xs text-slate-500 dark:text-slate-400">Loading PRO analytics...</p>}>
                <AnalyticsPanel />
              </Suspense>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
