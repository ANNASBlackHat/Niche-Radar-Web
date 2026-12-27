'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatDateTimeWib } from '@/lib/format';
import type { JobDoc, QuotaLedgerDoc, RunLogDoc } from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';

interface HealthViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

interface HealthResponse {
  quotas: QuotaLedgerDoc[];
  runLogs: RunLogDoc[];
  lastSuccessfulRun: RunLogDoc | null;
  jobs: JobDoc[];
  quietNiches: Array<{ key: string; name: string; recentVideos7d: number }>;
  expiringData: {
    videosExpiringSoon: number;
    channelsExpiringSoon: number;
  };
}

export default function HealthView({ authStatus, onRefreshAuth }: HealthViewProps) {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    if (!authStatus.dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<HealthResponse>('/api/health');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load health status.');
    } finally {
      setLoading(false);
    }
  }, [authStatus.dbConfigured]);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    apiFetch<HealthResponse>('/api/health')
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load health status.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured]);

  return (
    <AppShell
      title="Health"
      description="Provider API quota budgets, scheduled Kaggle engine runs, quiet niches, and 30-day API data expiry."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
      headerAction={
        <button
          type="button"
          onClick={loadHealth}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 h-24 animate-pulse"
              />
            ))}
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 h-56 animate-pulse" />
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-6 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* Summary Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Last successful run
              </p>
              <p className="mt-1.5 text-sm font-semibold font-mono text-slate-900 dark:text-slate-100">
                {data.lastSuccessfulRun
                  ? formatDateTimeWib(
                      data.lastSuccessfulRun.finished_at || data.lastSuccessfulRun.started_at
                    )
                  : 'No runs recorded'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {data.lastSuccessfulRun?.niche || 'All niches'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Quiet niches (7d)
              </p>
              <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                {data.quietNiches.length}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                0 new videos in last 7 days
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Stats expiring (&le; 7d)
              </p>
              <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                {data.expiringData.videosExpiringSoon}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                videos · {data.expiringData.channelsExpiringSoon} channels
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pending jobs
              </p>
              <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                {data.jobs.filter((j) => j.status === 'pending').length}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Waiting for Kaggle run
              </p>
            </div>
          </section>

          {/* Quota Ledger */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Provider quota usage
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Current quota windows recorded in <code className="font-mono">quota_ledger</code>.
            </p>

            {data.quotas.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                No quota windows recorded yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {data.quotas.map((q) => {
                  const pct =
                    q.limit > 0 ? Math.min(100, Math.round((q.used / q.limit) * 100)) : 0;
                  const high = pct >= 85;
                  return (
                    <div
                      key={q._id || `${q.provider}-${q.window_start}`}
                      className="space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                            {q.provider}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            ({q.window} · {formatDateTimeWib(q.window_start)})
                          </span>
                        </div>
                        <span
                          className={`font-mono font-medium ${
                            high
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {q.used.toLocaleString('en-US')} / {q.limit.toLocaleString('en-US')} (
                          {pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            high
                              ? 'bg-red-600 dark:bg-red-500'
                              : 'bg-slate-900 dark:bg-slate-200'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Quiet Niches */}
          {data.quietNiches.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Quiet niches
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configured niches with zero discovered videos over the past 7 days.
              </p>
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {data.quietNiches.map((n) => (
                  <li key={n.key} className="py-2.5 flex items-center justify-between">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {n.name}
                    </span>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {n.key}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Run Logs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Engine run logs
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recent executions written by the Python engine.
            </p>

            {data.runLogs.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                No run logs recorded yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Status</th>
                      <th className="py-2 pr-4 font-medium">Mode</th>
                      <th className="py-2 pr-4 font-medium">Niche</th>
                      <th className="py-2 pr-4 font-medium">Started</th>
                      <th className="py-2 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {data.runLogs.map((log) => (
                      <tr key={log._id || log.started_at}>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              log.status === 'ok'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {log.status === 'ok' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{log.status === 'ok' ? 'OK' : 'Error'}</span>
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-slate-800 dark:text-slate-200">
                          {log.mode}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300">
                          {log.niche || 'All'}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-slate-600 dark:text-slate-400">
                          {formatDateTimeWib(log.started_at)}
                        </td>
                        <td className="py-2.5 text-slate-600 dark:text-slate-400 max-w-md truncate">
                          {log.error
                            ? log.error
                            : log.summary
                              ? JSON.stringify(log.summary)
                              : 'Completed'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
