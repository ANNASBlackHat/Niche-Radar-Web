'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Compass,
  FolderKanban,
  Inbox,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Settings,
  Sliders,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import type { AuthStatus } from './AuthGate';
import ThemeToggle from './ThemeToggle';

interface AppShellProps {
  title: string;
  description?: string;
  headerAction?: React.ReactNode;
  authStatus: AuthStatus;
  onSignedOut: () => Promise<void>;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: '/', label: 'Inbox', icon: Inbox },
  { href: '/topics', label: 'Topics', icon: TrendingUp },
  { href: '/ideas', label: 'Ideas', icon: FolderKanban },
  { href: '/niches', label: 'Niches', icon: Compass },
  { href: '/learning', label: 'Learning', icon: Sliders },
  { href: '/health', label: 'Health', icon: Activity },
  { href: '/settings', label: 'Settings', icon: Settings },
];

const SIDEBAR_STORAGE_KEY = 'nr_sidebar_open';
const sidebarListeners = new Set<() => void>();

function subscribeSidebar(listener: () => void) {
  sidebarListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SIDEBAR_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getSidebarSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) !== 'false';
}

function getSidebarServerSnapshot(): boolean {
  return true;
}

function setSidebarOpenStorage(open: boolean) {
  window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(open));
  for (const listener of sidebarListeners) {
    listener();
  }
}

export default function AppShell({
  title,
  description,
  headerAction,
  authStatus,
  onSignedOut,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const sidebarOpen = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    getSidebarServerSnapshot
  );

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      await onSignedOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar (Expanded / Collapsed Icon Rail) */}
      <aside
        aria-label="Sidebar"
        className={`hidden lg:flex lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 dark:lg:border-slate-800 lg:bg-white dark:lg:bg-slate-900 lg:sticky lg:top-0 lg:h-screen transition-[width] duration-200 ${
          sidebarOpen ? 'lg:w-60' : 'lg:w-16'
        }`}
      >
        <div
          className={`h-14 flex items-center border-b border-slate-200 dark:border-slate-800 ${
            sidebarOpen ? 'px-4 justify-between gap-2' : 'px-2 justify-center'
          }`}
        >
          {sidebarOpen && (
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              <Radar className="w-5 h-5 text-red-600 dark:text-red-500" aria-hidden="true" />
              <span>Niche Radar</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setSidebarOpenStorage(!sidebarOpen)}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Collapse navigation' : 'Expand navigation'}
            title={sidebarOpen ? 'Collapse navigation' : 'Expand navigation'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors shrink-0"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav
          aria-label="Primary"
          className={`flex-1 py-4 space-y-1 overflow-y-auto ${
            sidebarOpen ? 'px-3' : 'px-2 flex flex-col items-center'
          }`}
        >
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                aria-label={!sidebarOpen ? item.label : undefined}
                title={!sidebarOpen ? item.label : undefined}
                className={`flex items-center rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  sidebarOpen
                    ? 'gap-3 px-3 py-2.5 w-full'
                    : 'justify-center w-10 h-10'
                } ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {sidebarOpen && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div
          className={`border-t border-slate-200 dark:border-slate-800 space-y-1 ${
            sidebarOpen ? 'p-3' : 'p-2 flex flex-col items-center'
          }`}
        >
          <ThemeToggle compact={!sidebarOpen} />
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            aria-label={!sidebarOpen ? (signingOut ? 'Signing out...' : 'Sign out') : undefined}
            title={!sidebarOpen ? (signingOut ? 'Signing out...' : 'Sign out') : undefined}
            className={`flex items-center rounded-md text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap ${
              sidebarOpen
                ? 'w-full gap-3 px-3 py-2.5 min-h-[40px]'
                : 'justify-center w-10 h-10'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            {sidebarOpen && <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          <Radar className="w-5 h-5 text-red-600 dark:text-red-500" aria-hidden="true" />
          <span>Niche Radar</span>
        </Link>

        <div className="flex items-center gap-1">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex items-center justify-center w-11 h-11 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-slate-900/40 dark:bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Navigation
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex items-center justify-center w-11 h-11 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile" className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 px-3 py-3 rounded-md text-sm font-medium min-h-[44px] ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <ThemeToggle />
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-md text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[44px]"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h1>
            {description && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                {description}
              </p>
            )}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>

        {!authStatus.dbConfigured && (
          <div className="mx-4 sm:mx-8 mt-6 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-sm text-amber-950 dark:text-amber-200">
            <p className="font-medium">MongoDB connection required</p>
            <p className="mt-1 text-amber-800 dark:text-amber-300">
              Set <code className="font-mono text-xs">MONGODB_URI</code> (and optionally{' '}
              <code className="font-mono text-xs">MONGODB_DB_NAME</code>) in server environment
              secrets to connect this control plane to your Python engine database.
            </p>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-6xl w-full">{children}</main>
      </div>
    </div>
  );
}
