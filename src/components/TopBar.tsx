import { useEffect, useRef, useState } from 'react';

export type AppSection = 'overview' | 'studio' | 'modules' | 'benchmarks' | 'cli';

interface TopBarProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  onPrefetch?: (section: AppSection) => void;
  onOpenCommandPalette?: () => void;
}

const NAV_ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'studio', label: 'Studio' },
  { id: 'modules', label: 'Modules' },
  { id: 'benchmarks', label: 'Benchmarks' },
  { id: 'cli', label: 'CLI' },
];

export function TopBar({ activeSection, onNavigate, onPrefetch, onOpenCommandPalette }: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const ctaTarget: AppSection = activeSection === 'studio' ? 'cli' : 'studio';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeSection]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectSection = (section: AppSection) => {
    setMobileMenuOpen(false);
    onNavigate(section);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/92 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#090c12]/92">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6 md:h-16 md:gap-8 lg:px-8">
        {/* Zone 1: Geometric emblem + crisp wordmark */}
        <button
          type="button"
          onClick={() => handleSelectSection('overview')}
          className="inline-flex min-h-[40px] items-center gap-2.5 font-display text-[19px] font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 dark:text-slate-50 dark:focus-visible:outline-blue-400"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-5 w-5 text-blue-700 dark:text-blue-400"
          >
            <rect
              x="3"
              y="3"
              width="18"
              height="18"
              rx="4.5"
              stroke="currentColor"
              strokeWidth="1.75"
              className="opacity-35"
            />
            <path
              d="M7.5 8.5L12 16.25L16.5 8.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Valdevra.js</span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden h-full md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                onMouseEnter={() => onPrefetch?.(item.id)}
                onFocus={() => onPrefetch?.(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex h-full items-center text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400 ${
                  isActive
                    ? 'text-slate-950 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-blue-700 dark:bg-blue-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action + accessible mobile menu toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectSection(ctaTarget)}
            onMouseEnter={() => onPrefetch?.(ctaTarget)}
            onFocus={() => onPrefetch?.(ctaTarget)}
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-slate-950 px-3.5 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:min-h-[38px] sm:px-4 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:outline-blue-400"
          >
            {activeSection === 'studio' ? 'Export Project' : 'Launch Studio'}
          </button>

          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 md:hidden dark:border-slate-800 dark:bg-[#101520] dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            {mobileMenuOpen ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="h-5 w-5"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 5l10 10M15 5L5 15" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="h-5 w-5"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible mobile navigation drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg md:hidden dark:border-slate-800 dark:bg-[#090c12]"
        >
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    onMouseEnter={() => onPrefetch?.(item.id)}
                    onFocus={() => onPrefetch?.(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:focus-visible:outline-blue-400 ${
                      isActive
                        ? 'bg-slate-100 text-slate-950 dark:bg-slate-800/80 dark:text-slate-50'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <span className="text-xs font-medium text-blue-700 dark:text-blue-400">Active</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {onOpenCommandPalette && (
            <div className="mt-2.5 border-t border-slate-200/80 pt-2.5 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenCommandPalette();
                }}
                className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-left text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-800 dark:bg-[#101520] dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
              >
                <span>Command Palette</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">⌘K</span>
              </button>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}
