import { useEffect, useState } from 'react';
import { TopBar, type AppSection } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { StudioView } from './components/StudioView';
import { ModulesView, type ModuleId } from './components/ModulesView';
import { BenchmarksView } from './components/BenchmarksView';
import { CliView } from './components/CliView';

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
      <TopBar activeSection={activeSection} onNavigate={handleNavigate} />

      <main className="flex-1">
        {activeSection === 'overview' && (
          <OverviewView onNavigate={handleNavigate} onOpenModule={handleOpenModule} />
        )}
        {activeSection === 'studio' && (
          <StudioView isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
        )}
        {activeSection === 'modules' && <ModulesView initialModule={activeModule} />}
        {activeSection === 'benchmarks' && <BenchmarksView />}
        {activeSection === 'cli' && <CliView />}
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

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <button type="button" onClick={() => handleNavigate('overview')} className="hover:text-slate-900 dark:hover:text-slate-100">
              Overview
            </button>
            <button type="button" onClick={() => handleNavigate('studio')} className="hover:text-slate-900 dark:hover:text-slate-100">
              Studio
            </button>
            <button type="button" onClick={() => handleNavigate('modules')} className="hover:text-slate-900 dark:hover:text-slate-100">
              Modules
            </button>
            <button type="button" onClick={() => handleNavigate('benchmarks')} className="hover:text-slate-900 dark:hover:text-slate-100">
              Benchmarks
            </button>
            <button type="button" onClick={() => handleNavigate('cli')} className="hover:text-slate-900 dark:hover:text-slate-100">
              CLI
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
