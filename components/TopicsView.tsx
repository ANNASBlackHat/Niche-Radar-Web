'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatCompactNumber, formatRelativeAge } from '@/lib/format';
import type { TopicGroup } from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';

interface TopicsViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

export default function TopicsView({ authStatus, onRefreshAuth }: TopicsViewProps) {
  const [topics, setTopics] = useState<TopicGroup[]>([]);
  const [nicheFilter, setNicheFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'rising' | 'channels' | 'videos'>('rising');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [savedVideoIds, setSavedVideoIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [error, setError] = useState<string | null>(null);

  const loadTopics = useCallback(async () => {
    if (!authStatus.dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nicheFilter !== 'all') params.set('niche', nicheFilter);
      const data = await apiFetch<{ topics: TopicGroup[] }>(
        `/api/topics?${params.toString()}`
      );
      setTopics(data.topics);
      if (data.topics.length > 0 && !expandedKey) {
        setExpandedKey(`${data.topics[0].topic}::${data.topics[0].niche || ''}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load topics.');
    } finally {
      setLoading(false);
    }
  }, [authStatus.dbConfigured, nicheFilter, expandedKey]);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    const params = new URLSearchParams();
    if (nicheFilter !== 'all') params.set('niche', nicheFilter);
    apiFetch<{ topics: TopicGroup[] }>(`/api/topics?${params.toString()}`)
      .then((data) => {
        if (!active) return;
        setTopics(data.topics);
        setExpandedKey((prev) =>
          prev || (data.topics.length > 0 ? `${data.topics[0].topic}::${data.topics[0].niche || ''}` : null)
        );
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load topics.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured, nicheFilter]);

  const distinctNiches = Array.from(
    new Set(topics.map((t) => t.niche).filter((x): x is string => Boolean(x)))
  );

  const sortedTopics = [...topics].sort((a, b) => {
    if (sortBy === 'channels') {
      if (b.channel_count !== a.channel_count) return b.channel_count - a.channel_count;
      return b.video_count - a.video_count;
    }
    if (sortBy === 'videos') {
      return b.video_count - a.video_count;
    }
    if (a.rising !== b.rising) return a.rising ? -1 : 1;
    if (b.channel_count !== a.channel_count) return b.channel_count - a.channel_count;
    return b.video_count - a.video_count;
  });

  const handleSaveIdea = async (videoId: string, title: string | null) => {
    try {
      await apiFetch('/api/ideas', {
        method: 'POST',
        body: JSON.stringify({
          video_id: videoId,
          link: `https://www.youtube.com/watch?v=${videoId}`,
          title_snapshot: title,
          stage: 'saved',
        }),
      });
      setSavedVideoIds((prev) => ({ ...prev, [videoId]: true }));
    } catch {
      // Ignore duplicate / error silently
    }
  };

  return (
    <AppShell
      title="Topics"
      description="Videos grouped by topic to highlight cross-channel momentum and rising angles."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
      headerAction={
        <button
          type="button"
          onClick={loadTopics}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <select
            value={nicheFilter}
            onChange={(e) => setNicheFilter(e.target.value)}
            aria-label="Filter topics by niche"
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[40px]"
          >
            <option value="all">All niches</option>
            {distinctNiches.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Sort topics"
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1"
        >
          {(
            [
              ['rising', 'Rising first'],
              ['channels', 'Most channels'],
              ['videos', 'Most videos'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSortBy(key)}
              aria-pressed={sortBy === key}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                sortBy === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 animate-pulse"
            >
              <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
              <div className="mt-2 h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-6 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : sortedTopics.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No topic clusters yet
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Topics appear automatically once videos are stored with a topic or finding keyword.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedTopics.map((group) => {
            const key = `${group.topic}::${group.niche || ''}`;
            const isExpanded = expandedKey === key;
            return (
              <section
                key={key}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(isExpanded ? null : key)}
                  aria-expanded={isExpanded}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {group.topic}
                      </h2>
                      {group.rising && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Rising</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>{group.niche || 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {group.channel_count}{' '}
                        {group.channel_count === 1 ? 'channel' : 'channels'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {group.video_count}{' '}
                        {group.video_count === 1 ? 'video' : 'videos'}
                      </span>
                      {group.avg_views_per_hour !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            Avg {formatCompactNumber(group.avg_views_per_hour)} views/hr
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {isExpanded ? (
                    <ChevronUp
                      className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronDown
                      className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {group.videos.map((v) => (
                      <div
                        key={v.video_id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <a
                            href={`https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:underline inline-flex items-center gap-1.5"
                          >
                            <span className="truncate max-w-xl">
                              {v.title || `Video ${v.video_id}`}
                            </span>
                            <ExternalLink
                              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                              aria-hidden="true"
                            />
                          </a>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{v.channel_title || 'Unknown channel'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatRelativeAge(
                                v.published_at || v.first_seen_at,
                                v.score_details?.age_hours
                              )}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {v.view_count !== null
                                ? `${formatCompactNumber(v.view_count)} views`
                                : 'Views expired'}
                            </span>
                            {typeof v.score_details?.views_per_hour === 'number' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  {formatCompactNumber(
                                    Math.round(v.score_details.views_per_hour)
                                  )}
                                  /hr
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={Boolean(savedVideoIds[v.video_id])}
                          onClick={() => handleSaveIdea(v.video_id, v.title)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-center"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {savedVideoIds[v.video_id] ? 'Saved to ideas' : 'Save as idea'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
