'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, RotateCcw, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatDateTimeWib } from '@/lib/format';
import type { ConfigChangelogDoc } from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';

interface LearningViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

interface LearningMetrics {
  usefulRate: number | null;
  usefulTotal: number;
  totalVotes: number;
  usefulPer100Searches: number | null;
  totalSearches: number;
  medianAlertAgeHours: number | null;
  keywordOriginStats: Array<{
    origin: string;
    count: number;
    active: number;
    winRate: number;
  }>;
}

function formatConfigValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export default function LearningView({ authStatus, onRefreshAuth }: LearningViewProps) {
  const [metrics, setMetrics] = useState<LearningMetrics | null>(null);
  const [changelog, setChangelog] = useState<ConfigChangelogDoc[]>([]);
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadLearning = useCallback(async () => {
    if (!authStatus.dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        metrics: LearningMetrics;
        changelog: ConfigChangelogDoc[];
      }>('/api/learning');
      setMetrics(data.metrics);
      setChangelog(data.changelog);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load learning data.');
    } finally {
      setLoading(false);
    }
  }, [authStatus.dbConfigured]);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    apiFetch<{ metrics: LearningMetrics; changelog: ConfigChangelogDoc[] }>('/api/learning')
      .then((data) => {
        if (!active) return;
        setMetrics(data.metrics);
        setChangelog(data.changelog);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load learning data.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured]);

  const handleAction = async (id: string, action: 'approve' | 'reject' | 'rollback') => {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch('/api/learning', {
        method: 'POST',
        body: JSON.stringify({ id, action }),
      });
      await loadLearning();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      title="Learning"
      description="Inspect radar efficiency, compare keyword origins, and approve or roll back configuration changes."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
      headerAction={
        <button
          type="button"
          onClick={loadLearning}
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
      ) : (
        <div className="space-y-6">
          {/* Metrics Strip */}
          {metrics && (
            <section
              aria-label="Radar efficiency metrics"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums"
            >
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Useful rate
                </p>
                <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                  {metrics.usefulRate !== null ? `${metrics.usefulRate}%` : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {metrics.usefulTotal} useful of {metrics.totalVotes} votes
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Useful per 100 searches
                </p>
                <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                  {metrics.usefulPer100Searches !== null
                    ? metrics.usefulPer100Searches
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {metrics.totalSearches} logged searches
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Median alert timing
                </p>
                <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                  {metrics.medianAlertAgeHours !== null
                    ? `${metrics.medianAlertAgeHours}h`
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Age when flagged as alerted
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Tracked changes
                </p>
                <p className="mt-1.5 text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                  {changelog.length}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {changelog.filter((c) => c.proposal_status === 'pending').length}{' '}
                  pending AI approval
                </p>
              </div>
            </section>
          )}

          {/* Keyword Origin Comparison */}
          {metrics && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Keyword origin comparison
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Comparing Thompson win rates across seed, algorithmic, and LLM-proposed terms.
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Origin</th>
                      <th className="py-2 pr-4 font-medium text-right">Total keywords</th>
                      <th className="py-2 pr-4 font-medium text-right">Active</th>
                      <th className="py-2 font-medium text-right">Mean win rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {metrics.keywordOriginStats.map((row) => (
                      <tr key={row.origin} className="h-10">
                        <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100 capitalize">
                          {row.origin}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                          {row.count}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                          {row.active}
                        </td>
                        <td className="py-2 text-right font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {row.count > 0 ? `${row.winRate}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Config Changelog & Proposals */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Change log & proposals
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every threshold, sentence, or rule change recorded with its source and rationale.
            </p>

            {changelog.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400 py-4">
                No configuration changes logged yet.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {changelog.map((entry) => {
                  const isPending = entry.proposal_status === 'pending';
                  const isRolledBack = entry.proposal_status === 'rolled_back';
                  const isRejected = entry.proposal_status === 'rejected';
                  const busy = busyId === entry._id;

                  return (
                    <div
                      key={entry._id || `${entry.version}-${entry.changed_at}`}
                      className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            v{entry.version}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-800 dark:text-slate-200">
                            {entry.key}
                          </span>
                          {entry.niche && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{entry.niche}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>by {entry.changed_by}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {formatDateTimeWib(entry.changed_at)}
                          </span>
                          {entry.proposal_status && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-medium ${
                                  isPending
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : isRejected || isRolledBack
                                      ? 'text-slate-500 dark:text-slate-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {entry.proposal_status}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-sm text-slate-800 dark:text-slate-200 font-mono break-all">
                          {formatConfigValue(entry.old_value)} →{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatConfigValue(entry.new_value)}
                          </span>
                        </p>

                        {entry.reason && (
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {entry.reason}
                          </p>
                        )}
                      </div>

                      {entry._id && (
                        <div className="flex items-center gap-2 shrink-0">
                          {isPending ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAction(entry._id!, 'approve')}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-700 dark:bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAction(entry._id!, 'reject')}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : (
                            !isRolledBack &&
                            !isRejected && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAction(entry._id!, 'rollback')}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Undo</span>
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
