'use client';

import { useEffect, useState } from 'react';
import { Lock, Radar } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import ThemeToggle from './ThemeToggle';

export interface AuthStatus {
  authenticated: boolean;
  envConfigured: boolean;
  needsSetup: boolean;
  dbConfigured: boolean;
  geminiConfigured: boolean;
}

interface AuthGateProps {
  children: (status: AuthStatus, refreshAuth: () => Promise<void>) => React.ReactNode;
}

export default function AuthGate({ children }: AuthGateProps) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadStatus = async () => {
    try {
      const data = await apiFetch<AuthStatus>('/api/auth/status');
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check authentication status.');
    }
  };

  useEffect(() => {
    let active = true;
    apiFetch<AuthStatus>('/api/auth/status')
      .then((data) => {
        if (active) setStatus(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to check authentication status.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setPassword('');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Passcode must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passcodes do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setPassword('');
      setConfirmPassword('');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!status) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4">
        <div className="w-full max-w-sm border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-6">
          <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 font-semibold">
            <Radar className="w-5 h-5 text-red-600 dark:text-red-500" aria-hidden="true" />
            <span>YouTube Radar</span>
          </div>
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Checking session...
          </p>
          {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
        </div>
      </div>
    );
  }

  if (!status.authenticated) {
    const isSetup = status.needsSetup;
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-12">
        <div className="w-full max-w-sm border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Radar className="w-5 h-5 text-red-600 dark:text-red-500" aria-hidden="true" />
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                YouTube Radar
              </h1>
            </div>
            <ThemeToggle compact />
          </div>

          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {isSetup
              ? 'Create a private owner passcode to lock this workspace. You can also override it via APP_OWNER_PASSWORD in server secrets.'
              : 'Enter the owner passcode to access your radar control plane.'}
          </p>

          <form onSubmit={isSetup ? handleSetup : handleLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="owner-passcode"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {isSetup ? 'New owner passcode' : 'Owner passcode'}
              </label>
              <input
                id="owner-passcode"
                type="password"
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetup ? 'Minimum 8 characters' : 'Enter passcode'}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
              />
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="confirm-passcode"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm passcode
                </label>
                <input
                  id="confirm-passcode"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-400/20"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 transition-colors min-h-[44px]"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>
                {submitting
                  ? isSetup
                    ? 'Saving passcode...'
                    : 'Signing in...'
                  : isSetup
                    ? 'Claim workspace'
                    : 'Sign in'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return <>{children(status, loadStatus)}</>;
}
