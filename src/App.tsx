import { lazy, Suspense, useEffect, useState } from 'react';
import { TopBar, type AppSection } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import type { ModuleId } from './components/ModulesView';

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

  const handleOpenModule = (moduleId: ModuleId) => {
    setActiveModule(moduleId);
    setActiveSection('modules');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (section: AppSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-blue-900"
      >
        Skip to main content
      </a>
      <TopBar activeSection={activeSection} onNavigate={handleNavigate} onPrefetch={preloadSection} />

      <main id="main-content" tabIndex={-1} className="flex-1">
        <Suspense fallback={<SectionLoader />}>
          {activeSection === 'overview' && (
            <OverviewView onNavigate={handleNavigate} onOpenModule={handleOpenModule} />
          )}
          {activeSection === 'studio' && (
            <StudioView isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
          )}
          {activeSection === 'modules' && <ModulesView initialModule={activeModule} />}
          {activeSection === 'benchmarks' && <BenchmarksView />}
          {activeSection === 'cli' && <CliView />}
        </Suspense>
      </main>

      <footer className="mt-16 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-display font-bold text-slate-900 dark:text-slate-50">
              Valdevra.js
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              High-performance zero-configuration TypeScript framework
            </span>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => handleNavigate('overview')}
              aria-current={activeSection === 'overview' ? 'page' : undefined}
              className="rounded hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:hover:text-slate-100"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('studio')}
              onMouseEnter={() => preloadSection('studio')}
              onFocus={() => preloadSection('studio')}
              aria-current={activeSection === 'studio' ? 'page' : undefined}
              className="rounded hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:hover:text-slate-100"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('modules')}
              onMouseEnter={() => preloadSection('modules')}
              onFocus={() => preloadSection('modules')}
              aria-current={activeSection === 'modules' ? 'page' : undefined}
              className="rounded hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:hover:text-slate-100"
            >
              Modules
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('benchmarks')}
              onMouseEnter={() => preloadSection('benchmarks')}
              onFocus={() => preloadSection('benchmarks')}
              aria-current={activeSection === 'benchmarks' ? 'page' : undefined}
              className="rounded hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:hover:text-slate-100"
            >
              Benchmarks
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('cli')}
              onMouseEnter={() => preloadSection('cli')}
              onFocus={() => preloadSection('cli')}
              aria-current={activeSection === 'cli' ? 'page' : undefined}
              className="rounded hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:hover:text-slate-100"
            >
              CLI
            </button>
          </nav>
        </div>
      </footer>
    </div>
  );
}
