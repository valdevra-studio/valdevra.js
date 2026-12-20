import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar, type AppSection } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { CommandPalette, type CommandPaletteAction } from './components/CommandPalette';
import { MODULE_CATALOG, type ModuleId } from './components/moduleCatalog';

const loadStudioView = () =>
  import('./components/StudioView').then(({ StudioView: component }) => ({ default: component }));
const loadModulesView = () =>
  import('./components/ModulesView').then(({ ModulesView: component }) => ({ default: component }));
const loadBenchmarksView = () =>
  import('./components/BenchmarksView').then(({ BenchmarksView: component }) => ({
    default: component,
  }));
const loadCliView = () =>
  import('./components/CliView').then(({ CliView: component }) => ({ default: component }));

const StudioView = lazy(loadStudioView);
const ModulesView = lazy(loadModulesView);
const BenchmarksView = lazy(loadBenchmarksView);
const CliView = lazy(loadCliView);

export function preloadSection(section: AppSection): void {
  if (section === 'studio') void loadStudioView();
  else if (section === 'modules') void loadModulesView();
  else if (section === 'benchmarks') void loadBenchmarksView();
  else if (section === 'cli') void loadCliView();
}

export function SectionLoader() {
  return (
    <div
      className="vwf-section-loader pointer-events-none flex min-h-[60vh] w-full select-none items-center justify-center bg-transparent"
      role="status"
      aria-live="polite"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        className="h-7 w-7 animate-spin text-slate-500/60 dark:text-slate-400/55"
      >
        <circle
          cx="12"
          cy="12"
          r="9.5"
          stroke="currentColor"
          strokeWidth="1.75"
          className="opacity-20"
        />
        <path
          d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
      <span className="sr-only">Loading section</span>
    </div>
  );
}

function resolveInitialSection(): AppSection {
  if (typeof window === 'undefined') return 'overview';
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'studio' || view === 'modules' || view === 'benchmarks' || view === 'cli') {
    return view;
  }
  if (params.get('autostart') === '1') {
    return 'studio';
  }
  return 'overview';
}

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>(resolveInitialSection);
  const [activeModule, setActiveModule] = useState<ModuleId>('signals');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const [isDark, setIsDark] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('valdevra_theme') === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('valdevra_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  const openCommandPalette = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      lastFocusRef.current = document.activeElement;
    }
    setPaletteOpen(true);
  };

  const closeCommandPalette = (restoreFocus = true) => {
    setPaletteOpen(false);
    if (restoreFocus && lastFocusRef.current) {
      const target = lastFocusRef.current;
      window.setTimeout(() => {
        if (target.isConnected) target.focus();
      }, 0);
    }
  };

  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => {
          if (prev) {
            const target = lastFocusRef.current;
            if (target) {
              window.setTimeout(() => {
                if (target.isConnected) target.focus();
              }, 0);
            }
            return false;
          }
          if (document.activeElement instanceof HTMLElement) {
            lastFocusRef.current = document.activeElement;
          }
          return true;
        });
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const handleOpenModule = (moduleId: ModuleId) => {
    setActiveModule(moduleId);
    setActiveSection('modules');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (section: AppSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const commandActions = useMemo<CommandPaletteAction[]>(() => {
    const workspaceCommands: CommandPaletteAction[] = [
      {
        id: 'nav-overview',
        group: 'Workspaces',
        label: 'Overview',
        description: 'Architectural summary, subsystem ledger, and framework examples',
        shortcut: '1',
        onSelect: () => handleNavigate('overview'),
      },
      {
        id: 'nav-studio',
        group: 'Workspaces',
        label: 'Pro Studio',
        description: 'Live in-browser TypeScript editor with signals, runtime, and AI inspector',
        shortcut: '2',
        onSelect: () => handleNavigate('studio'),
      },
      {
        id: 'nav-modules',
        group: 'Workspaces',
        label: 'Interactive Modules (27)',
        description: 'Test @valdevra/core subsystems directly against HTTP and WebSockets',
        shortcut: '3',
        onSelect: () => handleNavigate('modules'),
      },
      {
        id: 'nav-benchmarks',
        group: 'Workspaces',
        label: 'Live Runtime Benchmarks',
        description: '12-suite Browser Thread and Node Server micro-benchmarks',
        shortcut: '4',
        onSelect: () => handleNavigate('benchmarks'),
      },
      {
        id: 'nav-cli',
        group: 'Workspaces',
        label: 'CLI & Starter Exporter',
        description: 'Configure targets, scaffold modules, and download ZIP starter kits',
        shortcut: '5',
        onSelect: () => handleNavigate('cli'),
      },
    ];

    const quickCommands: CommandPaletteAction[] = [
      {
        id: 'action-toggle-theme',
        group: 'Actions',
        label: isDark ? 'Switch to Light Appearance' : 'Switch to Dark Appearance',
        description: 'Toggle global color theme across all workspace surfaces',
        keywords: 'theme light dark mode appearance',
        onSelect: () => setIsDark((d) => !d),
      },
      {
        id: 'action-export-zip',
        group: 'Actions',
        label: 'Configure & Export Starter (.zip)',
        description: 'Open CLI Starter Generator with Edge, Node.js, and Docker presets',
        keywords: 'download scaffold zip export',
        onSelect: () => handleNavigate('cli'),
      },
      {
        id: 'action-run-benchmarks',
        group: 'Actions',
        label: 'Run 10-Suite Runtime Benchmarks',
        description: 'Open live ops/s and latency benchmark comparison suite',
        keywords: 'performance speed telemetry ops',
        onSelect: () => handleNavigate('benchmarks'),
      },
    ];

    const moduleCommands: CommandPaletteAction[] = MODULE_CATALOG.map((mod) => ({
      id: `mod-${mod.id}`,
      group: 'Modules',
      label: mod.name,
      description: mod.summary,
      keywords: mod.id,
      onSelect: () => handleOpenModule(mod.id),
    }));

    return [...workspaceCommands, ...quickCommands, ...moduleCommands];
  }, [isDark]);

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafb] text-slate-900 dark:bg-[#090c12] dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-blue-900"
      >
        Skip to main content
      </a>
      <TopBar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onPrefetch={preloadSection}
        onOpenCommandPalette={openCommandPalette}
      />

      <main id="main-content" tabIndex={-1} className="flex-1">
        <Suspense fallback={<SectionLoader />}>
          {activeSection === 'overview' && (
            <OverviewView
              onNavigate={handleNavigate}
              onOpenModule={handleOpenModule}
              onOpenCommandPalette={openCommandPalette}
            />
          )}
          {activeSection === 'studio' && (
            <StudioView isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
          )}
          {activeSection === 'modules' && <ModulesView initialModule={activeModule} />}
          {activeSection === 'benchmarks' && <BenchmarksView />}
          {activeSection === 'cli' && <CliView />}
        </Suspense>
      </main>

      <footer className="mt-12 border-t border-slate-200/90 bg-white sm:mt-20 dark:border-slate-800/90 dark:bg-[#090c12]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-6 sm:py-8 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-display font-bold tracking-tight text-slate-950 dark:text-slate-50">
              Valdevra.js
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              High-performance zero-configuration TypeScript framework
            </span>
          </div>

          <div className="flex w-full flex-col items-start gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600 sm:gap-5 dark:text-slate-400">
              <button
                type="button"
                onClick={() => handleNavigate('overview')}
                aria-current={activeSection === 'overview' ? 'page' : undefined}
                className="inline-flex min-h-[40px] items-center rounded py-1 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:hover:text-slate-100"
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('studio')}
                onMouseEnter={() => preloadSection('studio')}
                onFocus={() => preloadSection('studio')}
                aria-current={activeSection === 'studio' ? 'page' : undefined}
                className="inline-flex min-h-[40px] items-center rounded py-1 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:hover:text-slate-100"
              >
                Studio
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('modules')}
                onMouseEnter={() => preloadSection('modules')}
                onFocus={() => preloadSection('modules')}
                aria-current={activeSection === 'modules' ? 'page' : undefined}
                className="inline-flex min-h-[40px] items-center rounded py-1 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:hover:text-slate-100"
              >
                Modules
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('benchmarks')}
                onMouseEnter={() => preloadSection('benchmarks')}
                onFocus={() => preloadSection('benchmarks')}
                aria-current={activeSection === 'benchmarks' ? 'page' : undefined}
                className="inline-flex min-h-[40px] items-center rounded py-1 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:hover:text-slate-100"
              >
                Benchmarks
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('cli')}
                onMouseEnter={() => preloadSection('cli')}
                onFocus={() => preloadSection('cli')}
                aria-current={activeSection === 'cli' ? 'page' : undefined}
                className="inline-flex min-h-[40px] items-center rounded py-1 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 dark:hover:text-slate-100"
              >
                CLI
              </button>
            </nav>

            <span aria-hidden="true" className="hidden h-3.5 w-px bg-slate-200 sm:inline-block dark:bg-slate-800" />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCommandPalette}
                aria-label="Open command palette"
                className="inline-flex min-h-[40px] items-center rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 sm:py-1 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:focus-visible:outline-blue-400"
              >
                Command Palette · ⌘K
              </button>

              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                aria-pressed={isDark}
                aria-label={isDark ? 'Switch site appearance to light mode' : 'Switch site appearance to dark mode'}
                className="inline-flex min-h-[40px] items-center rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-0 sm:px-2.5 sm:py-1 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:focus-visible:outline-blue-400"
              >
                {isDark ? 'Appearance: Dark' : 'Appearance: Light'}
              </button>
            </div>
          </div>
        </div>
      </footer>

      <CommandPalette
        isOpen={paletteOpen}
        actions={commandActions}
        onClose={() => closeCommandPalette(true)}
      />
    </div>
  );
}

