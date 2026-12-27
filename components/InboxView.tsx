'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiFetch } from '@/lib/api-client';
import { formatDateTimeWib } from '@/lib/format';
import type { JobDoc, KeywordOrigin, VideoDoc } from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';
import VideoCard from './VideoCard';

const PAGE_SIZE = 30;

interface InboxViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

interface NicheOption {
  key: string;
  name: string;
}

interface KeywordOption {
  term: string;
  origin: KeywordOrigin | null;
}

interface VideosResponse {
  videos: VideoDoc[];
  niches: NicheOption[];
  keywords?: KeywordOption[];
  total: number;
  hasMore: boolean;
}

type VoteFilter = 'all' | 'unreviewed' | 'like' | 'made' | 'dislike';
type ChannelTierFilter = 'all' | 'small' | 'medium' | 'large' | 'new';
type ChannelStatusFilter = 'all' | 'favorite' | 'watched' | 'candidate' | 'blocked';
type OriginFilter = 'all' | 'seed' | 'algorithm' | 'llm';
type MinRatioFilter = '' | '1' | '2' | '5' | '10';
type DurationFilter = 'all' | '4-10' | '10-20' | '20+';
type SourceFilter = 'all' | 'youtube_api' | 'rss';

function formatOriginLabel(origin: KeywordOrigin | null): string {
  if (origin === 'seed') return 'Seed';
  if (origin === 'algorithm') return 'Algorithm';
  if (origin === 'llm') return 'AI Explore';
  return '';
}

export default function InboxView({ authStatus, onRefreshAuth }: InboxViewProps) {
  const [videos, setVideos] = useState<VideoDoc[]>([]);
  const [niches, setNiches] = useState<NicheOption[]>([]);
  const [keywordOptions, setKeywordOptions] = useState<KeywordOption[]>([]);
  const [jobs, setJobs] = useState<JobDoc[]>([]);
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const [nicheFilter, setNicheFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'alerted' | 'tracking' | 'rejected'>('all');
  const [dateRange, setDateRange] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'rising' | 'ratio' | 'views'>('newest');
  const [searchQuery, setSearchQuery] = useState('');

  const [voteFilter, setVoteFilter] = useState<VoteFilter>('all');
  const [hideReuploads, setHideReuploads] = useState(false);
  const [channelTier, setChannelTier] = useState<ChannelTierFilter>('all');
  const [channelStatus, setChannelStatus] = useState<ChannelStatusFilter>('all');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [keywordFilter, setKeywordFilter] = useState('');
  const [nearMissOnly, setNearMissOnly] = useState(false);
  const [minRatio, setMinRatio] = useState<MinRatioFilter>('');
  const [minViews, setMinViews] = useState('');
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [pasteUrl, setPasteUrl] = useState('');
  const [pasteNote, setPasteNote] = useState('');
  const [pasteNiche, setPasteNiche] = useState('');
  const [submittingJob, setSubmittingJob] = useState(false);
  const [jobMessage, setJobMessage] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [showJobs, setShowJobs] = useState(false);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const filterKeyRef = useRef('');

  const filterKey = [
    nicheFilter,
    statusFilter,
    dateRange,
    sortBy,
    searchQuery.trim(),
    voteFilter,
    hideReuploads,
    channelTier,
    channelStatus,
    originFilter,
    keywordFilter,
    nearMissOnly,
    minRatio,
    minViews,
    durationFilter,
    sourceFilter,
  ].join('|');

  const buildParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      if (nicheFilter !== 'all') params.set('niche', nicheFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateRange !== 'all') params.set('dateRange', dateRange);
      params.set('sort', sortBy);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (voteFilter !== 'all') params.set('vote', voteFilter);
      if (hideReuploads) params.set('hideReuploads', 'true');
      if (channelTier !== 'all') params.set('channelTier', channelTier);
      if (channelStatus !== 'all') params.set('channelStatus', channelStatus);
      if (originFilter !== 'all') params.set('origin', originFilter);
      if (keywordFilter) params.set('keyword', keywordFilter);
      if (nearMissOnly) params.set('nearMiss', 'true');
      if (minRatio) params.set('minRatio', minRatio);
      if (minViews) params.set('minViews', minViews);
      if (durationFilter !== 'all') params.set('duration', durationFilter);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(offset));
      return params;
    },
    [
      channelStatus,
      channelTier,
      dateRange,
      durationFilter,
      hideReuploads,
      keywordFilter,
      minRatio,
      minViews,
      nearMissOnly,
      nicheFilter,
      originFilter,
      searchQuery,
      sortBy,
      sourceFilter,
      statusFilter,
      voteFilter,
    ]
  );

  const fetchVideos = useCallback(async () => {
    if (!authStatus.dbConfigured) {
      setLoading(false);
      return;
    }
    const requestKey = filterKey;
    filterKeyRef.current = requestKey;
    loadingMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setLoadMoreError(null);
    try {
      const params = buildParams(0);
      const [vidData, jobData] = await Promise.all([
        apiFetch<VideosResponse>(`/api/videos?${params.toString()}`),
        apiFetch<{ jobs: JobDoc[] }>('/api/jobs'),
      ]);
      if (filterKeyRef.current !== requestKey) return;
      setVideos(vidData.videos);
      setNiches(vidData.niches);
      if (Array.isArray(vidData.keywords)) setKeywordOptions(vidData.keywords);
      setTotal(vidData.total);
      setHasMore(vidData.hasMore);
      setJobs(jobData.jobs);
    } catch (err) {
      if (filterKeyRef.current === requestKey) {
        setError(err instanceof Error ? err.message : 'Failed to load inbox.');
      }
    } finally {
      if (filterKeyRef.current === requestKey) {
        setLoading(false);
      }
    }
  }, [authStatus.dbConfigured, buildParams, filterKey]);

  const loadMore = useCallback(async () => {
    if (!authStatus.dbConfigured || !hasMore || loadingMoreRef.current || loading) return;
    const requestKey = filterKey;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const params = buildParams(videos.length);
      const vidData = await apiFetch<VideosResponse>(`/api/videos?${params.toString()}`);
      if (filterKeyRef.current !== requestKey) return;
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.video_id));
        const next = vidData.videos.filter((v) => !seen.has(v.video_id));
        return [...prev, ...next];
      });
      setTotal(vidData.total);
      setHasMore(vidData.hasMore);
    } catch (err) {
      if (filterKeyRef.current === requestKey) {
        setLoadMoreError(err instanceof Error ? err.message : 'Failed to load more videos.');
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [authStatus.dbConfigured, buildParams, filterKey, hasMore, loading, videos.length]);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    const requestKey = filterKey;
    filterKeyRef.current = requestKey;
    loadingMoreRef.current = false;
    const params = buildParams(0);

    Promise.all([
      apiFetch<VideosResponse>(`/api/videos?${params.toString()}`),
      apiFetch<{ jobs: JobDoc[] }>('/api/jobs'),
    ])
      .then(([vidData, jobData]) => {
        if (!active || filterKeyRef.current !== requestKey) return;
        setVideos(vidData.videos);
        setNiches(vidData.niches);
        if (Array.isArray(vidData.keywords)) setKeywordOptions(vidData.keywords);
        setTotal(vidData.total);
        setHasMore(vidData.hasMore);
        setJobs(jobData.jobs);
        setError(null);
        setLoadMoreError(null);
      })
      .catch((err) => {
        if (active && filterKeyRef.current === requestKey) {
          setError(err instanceof Error ? err.message : 'Failed to load inbox.');
        }
      })
      .finally(() => {
        if (active && filterKeyRef.current === requestKey) {
          setLoading(false);
          setLoadingMore(false);
        }
      });

    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured, buildParams, filterKey]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading || loadingMore || Boolean(loadMoreError)) {
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { root: null, rootMargin: '320px 0px', threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, loadMoreError, loadMore]);

  const startFilterReset = (apply: () => void) => {
    loadingMoreRef.current = false;
    setLoading(true);
    setHasMore(false);
    setLoadMoreError(null);
    apply();
  };

  const resetAllFilters = () => {
    startFilterReset(() => {
      setNicheFilter('all');
      setStatusFilter('all');
      setDateRange('all');
      setSearchQuery('');
      setVoteFilter('all');
      setHideReuploads(false);
      setChannelTier('all');
      setChannelStatus('all');
      setOriginFilter('all');
      setKeywordFilter('');
      setNearMissOnly(false);
      setMinRatio('');
      setMinViews('');
      setDurationFilter('all');
      setSourceFilter('all');
    });
  };

  const advancedCount = [
    voteFilter === 'like' || voteFilter === 'made' || voteFilter === 'dislike',
    channelTier !== 'all',
    channelStatus !== 'all',
    originFilter !== 'all',
    keywordFilter !== '',
    nearMissOnly,
    minRatio !== '',
    minViews !== '',
    durationFilter !== 'all',
    sourceFilter !== 'all',
  ].filter(Boolean).length;

  const hasAnyActiveFilter =
    nicheFilter !== 'all' ||
    statusFilter !== 'all' ||
    dateRange !== 'all' ||
    searchQuery.trim() !== '' ||
    voteFilter !== 'all' ||
    hideReuploads ||
    advancedCount > 0;

  const visibleKeywordOptions =
    originFilter === 'all'
      ? keywordOptions
      : keywordOptions.filter((kw) => kw.origin === originFilter);

  const handleVideoUpdated = (videoId: string, patch: Partial<VideoDoc>) => {
    setVideos((prev) =>
      prev.map((v) => (v.video_id === videoId ? { ...v, ...patch } : v))
    );
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJobError(null);
    setJobMessage(null);
    setSubmittingJob(true);
    try {
      const res = await apiFetch<{ job: JobDoc }>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          type: 'ingest_url',
          url: pasteUrl,
          niche: pasteNiche || (nicheFilter !== 'all' ? nicheFilter : null),
          note: pasteNote,
        }),
      });
      setJobs((prev) => [res.job, ...prev]);
      setPasteUrl('');
      setPasteNote('');
      setShowJobs(true);
      setJobMessage(
        'Link queued (status: pending). The Python engine will enrich it on the next daily scheduled Kaggle run.'
      );
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Failed to queue link.');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleQueueRun = async () => {
    setJobError(null);
    setJobMessage(null);
    setSubmittingJob(true);
    try {
      const res = await apiFetch<{ job: JobDoc }>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          type: 'run_cycle',
          niche: nicheFilter !== 'all' ? nicheFilter : null,
        }),
      });
      setJobs((prev) => [res.job, ...prev]);
      setShowJobs(true);
      setJobMessage(
        'Search cycle queued (status: pending). Runs on the next scheduled Kaggle execution unless an on-demand trigger is enabled.'
      );
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Failed to queue search run.');
    } finally {
      setSubmittingJob(false);
    }
  };

  return (
    <AppShell
      title="Inbox"
      description="Review discovered uploads, inspect why each video surfaced, and record single-vote feedback shared with Telegram."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
      headerAction={
        <button
          type="button"
          disabled={submittingJob || !authStatus.dbConfigured}
          onClick={handleQueueRun}
          className="inline-flex items-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap min-h-[40px]"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Queue search run</span>
        </button>
      }
    >
      {/* Paste-a-Link Enrichment Form */}
      <section
        aria-label="Paste a video link"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Queue a video from your own feed
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Writes an <code className="font-mono">ingest_url</code> job with status{' '}
              <code className="font-mono">pending</code> for the next daily Kaggle run.
            </p>
          </div>
          {jobs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowJobs((s) => !s)}
              className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 whitespace-nowrap py-1"
            >
              {showJobs ? 'Hide queued jobs' : `View queued jobs (${jobs.length})`}
            </button>
          )}
        </div>

        <form onSubmit={handlePasteSubmit} className="grid grid-cols-1 md:grid-cols-[1fr_180px_1fr_auto] gap-2.5">
          <div className="relative">
            <Link2
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              required
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="Paste YouTube URL or 11-char video ID"
              aria-label="YouTube video URL or ID"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[42px]"
            />
          </div>

          <select
            value={pasteNiche}
            onChange={(e) => setPasteNiche(e.target.value)}
            aria-label="Target niche"
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[42px]"
          >
            <option value="">Auto / current niche</option>
            {niches.map((n) => (
              <option key={n.key} value={n.key}>
                {n.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={pasteNote}
            onChange={(e) => setPasteNote(e.target.value)}
            placeholder="Optional note (why this caught your eye)"
            aria-label="Note"
            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[42px]"
          />

          <button
            type="submit"
            disabled={submittingJob || !authStatus.dbConfigured}
            className="rounded-md border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-900 dark:hover:bg-slate-100 hover:text-white dark:hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap min-h-[42px]"
          >
            {submittingJob ? 'Queuing...' : 'Queue link'}
          </button>
        </form>

        {jobMessage && (
          <p className="mt-3 text-xs font-medium text-emerald-800 dark:text-emerald-400">
            {jobMessage}
          </p>
        )}
        {jobError && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-700 dark:text-red-400">
            {jobError}
          </p>
        )}

        {showJobs && jobs.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Recent queued jobs
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-1.5 pr-4 font-medium">Type</th>
                    <th className="py-1.5 pr-4 font-medium">Target</th>
                    <th className="py-1.5 pr-4 font-medium">Status</th>
                    <th className="py-1.5 font-medium text-right">Queued at</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {jobs.slice(0, 6).map((job) => (
                    <tr key={job._id || job.created_at}>
                      <td className="py-2 pr-4 font-mono text-slate-800 dark:text-slate-200">
                        {job.type}
                      </td>
                      <td className="py-2 pr-4 text-slate-700 dark:text-slate-300 truncate max-w-xs">
                        {typeof job.payload?.url === 'string'
                          ? job.payload.url
                          : typeof job.payload?.niche === 'string'
                            ? `Niche: ${job.payload.niche}`
                            : 'All active niches'}
                      </td>
                      <td className="py-2 pr-4 font-medium">
                        <span
                          className={
                            job.status === 'done'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : job.status === 'failed'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="py-2 text-right font-mono text-slate-500 dark:text-slate-400">
                        {formatDateTimeWib(job.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Filter & Sort Toolbar */}
      <section aria-label="Filter videos" className="mt-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                const value = e.target.value;
                startFilterReset(() => setSearchQuery(value));
              }}
              placeholder="Search title, channel, keyword, or topic..."
              aria-label="Search videos"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[40px]"
            />
          </div>

          <select
            value={nicheFilter}
            onChange={(e) => {
              const value = e.target.value;
              startFilterReset(() => {
                setNicheFilter(value);
                setKeywordFilter('');
              });
            }}
            aria-label="Filter by niche"
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[40px]"
          >
            <option value="all">All niches</option>
            {niches.map((n) => (
              <option key={n.key} value={n.key}>
                {n.name}
              </option>
            ))}
          </select>

          <select
            value={dateRange}
            onChange={(e) => {
              const value = e.target.value as 'all' | '24h' | '7d' | '30d';
              startFilterReset(() => setDateRange(value));
            }}
            aria-label="Filter by date"
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[40px]"
          >
            <option value="all">Any date</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>

          <button
            type="button"
            onClick={fetchVideos}
            aria-label="Refresh inbox"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Status segmented filter */}
          <div
            role="group"
            aria-label="Filter by status"
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1"
          >
            {(
              [
                ['all', 'All'],
                ['alerted', 'Alerted'],
                ['tracking', 'Tracking'],
                ['rejected', 'Rejected'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => startFilterReset(() => setStatusFilter(key))}
                aria-pressed={statusFilter === key}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick triage toggles */}
            <button
              type="button"
              onClick={() =>
                startFilterReset(() =>
                  setVoteFilter((prev) => (prev === 'unreviewed' ? 'all' : 'unreviewed'))
                )
              }
              aria-pressed={voteFilter === 'unreviewed'}
              className={`inline-flex items-center rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap min-h-[38px] ${
                voteFilter === 'unreviewed'
                  ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Unreviewed only
            </button>

            <button
              type="button"
              onClick={() => startFilterReset(() => setHideReuploads((v) => !v))}
              aria-pressed={hideReuploads}
              className={`inline-flex items-center rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap min-h-[38px] ${
                hideReuploads
                  ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Hide re-uploads
            </button>

            {/* Sort segmented filter */}
            <div
              role="group"
              aria-label="Sort videos"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1"
            >
              {(
                [
                  ['newest', 'Newest'],
                  ['rising', 'Fastest rising'],
                  ['ratio', 'Views / Subs'],
                  ['views', 'Most views'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => startFilterReset(() => setSortBy(key))}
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

            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              aria-expanded={advancedOpen}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap min-h-[38px] ${
                advancedOpen || advancedCount > 0
                  ? 'border-slate-900 dark:border-slate-300 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">
                Advanced filters{advancedCount > 0 ? ` (${advancedCount})` : ''}
              </span>
              {advancedOpen ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Filters Drawer */}
        {advancedOpen && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="filter-vote"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Review vote
                </label>
                <select
                  id="filter-vote"
                  value={voteFilter}
                  onChange={(e) => {
                    const value = e.target.value as VoteFilter;
                    startFilterReset(() => setVoteFilter(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="all">All votes</option>
                  <option value="unreviewed">Unreviewed</option>
                  <option value="like">Useful</option>
                  <option value="made">I made this</option>
                  <option value="dislike">Passed</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-channel-tier"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Channel size tier
                </label>
                <select
                  id="filter-channel-tier"
                  value={channelTier}
                  onChange={(e) => {
                    const value = e.target.value as ChannelTierFilter;
                    startFilterReset(() => setChannelTier(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="all">All sizes</option>
                  <option value="small">Small (&lt;10k)</option>
                  <option value="medium">Medium (10k–100k)</option>
                  <option value="large">Large (&gt;100k)</option>
                  <option value="new">New channel (&lt;60d)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-channel-status"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Channel status
                </label>
                <select
                  id="filter-channel-status"
                  value={channelStatus}
                  onChange={(e) => {
                    const value = e.target.value as ChannelStatusFilter;
                    startFilterReset(() => setChannelStatus(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="all">All channels</option>
                  <option value="favorite">Favorite</option>
                  <option value="watched">Watched</option>
                  <option value="candidate">Candidate</option>
                  <option value="blocked">Blocked</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-origin"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Keyword origin
                </label>
                <select
                  id="filter-origin"
                  value={originFilter}
                  onChange={(e) => {
                    const value = e.target.value as OriginFilter;
                    startFilterReset(() => {
                      setOriginFilter(value);
                      if (
                        value !== 'all' &&
                        keywordFilter &&
                        !keywordOptions.some(
                          (kw) => kw.term === keywordFilter && kw.origin === value
                        )
                      ) {
                        setKeywordFilter('');
                      }
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="all">All origins</option>
                  <option value="seed">Seed</option>
                  <option value="algorithm">Algorithm</option>
                  <option value="llm">AI Explore</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-keyword"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Finding keyword
                </label>
                <select
                  id="filter-keyword"
                  value={keywordFilter}
                  onChange={(e) => {
                    const value = e.target.value;
                    startFilterReset(() => setKeywordFilter(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="">All keywords</option>
                  {visibleKeywordOptions.map((kw) => {
                    const originText = formatOriginLabel(kw.origin);
                    return (
                      <option key={kw.term} value={kw.term}>
                        {originText ? `${kw.term} (${originText})` : kw.term}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-min-ratio"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Min Views / Subs
                </label>
                <select
                  id="filter-min-ratio"
                  value={minRatio}
                  onChange={(e) => {
                    const value = e.target.value as MinRatioFilter;
                    startFilterReset(() => setMinRatio(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="">Any ratio</option>
                  <option value="1">≥ 1x subs</option>
                  <option value="2">≥ 2x subs</option>
                  <option value="5">≥ 5x subs</option>
                  <option value="10">≥ 10x subs</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-duration"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Duration
                </label>
                <select
                  id="filter-duration"
                  value={durationFilter}
                  onChange={(e) => {
                    const value = e.target.value as DurationFilter;
                    startFilterReset(() => setDurationFilter(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="all">Any duration</option>
                  <option value="4-10">4–10 min</option>
                  <option value="10-20">10–20 min</option>
                  <option value="20+">20+ min</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-source"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Discovery source
                </label>
                <select
                  id="filter-source"
                  value={sourceFilter}
                  onChange={(e) => {
                    const value = e.target.value as SourceFilter;
                    startFilterReset(() => setSourceFilter(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px]"
                >
                  <option value="all">All sources</option>
                  <option value="youtube_api">youtube_api</option>
                  <option value="rss">rss</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-min-views"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Min total views
                </label>
                <select
                  id="filter-min-views"
                  value={minViews}
                  onChange={(e) => {
                    const value = e.target.value;
                    startFilterReset(() => setMinViews(value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none min-h-[38px] tabular-nums"
                >
                  <option value="">Any views</option>
                  <option value="1000">1k+ views</option>
                  <option value="5000">5k+ views</option>
                  <option value="10000">10k+ views</option>
                  <option value="50000">50k+ views</option>
                  <option value="100000">100k+ views</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={nearMissOnly}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    startFilterReset(() => setNearMissOnly(checked));
                  }}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 focus:ring-slate-900"
                />
                <span>Near-misses only (barely missed alert threshold)</span>
              </label>

              {hasAnyActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset all filters</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Video List */}
      <section aria-label="Discovered videos" className="mt-5 space-y-3">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row gap-5 animate-pulse"
              >
                <div className="aspect-video w-full sm:w-56 bg-slate-200 dark:bg-slate-800 rounded-md shrink-0" />
                <div className="flex-1 space-y-3 py-1">
                  <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                  <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                  <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-6 text-sm text-red-700 dark:text-red-400">
            <p className="font-medium">Unable to load videos</p>
            <p className="mt-1">{error}</p>
          </div>
        ) : videos.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No videos match these filters
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              Adjust your active filters above, or queue a YouTube link to inspect on the next engine run.
            </p>
            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset all filters</span>
              </button>
            )}
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3"
          >
            {videos.map((video) => (
              <VideoCard
                key={video.video_id}
                video={video}
                onUpdated={handleVideoUpdated}
              />
            ))}

            {/* Auto-load scroll sentinel & Load more fallback */}
            <div className="pt-3 pb-2 flex flex-col items-center gap-2.5">
              {hasMore && <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />}

              {total !== null && (
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Showing {videos.length.toLocaleString()} of {total.toLocaleString()} videos
                </p>
              )}

              {loadMoreError && (
                <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">
                  {loadMoreError}
                </p>
              )}

              {hasMore && (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors min-h-[38px]"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {loadingMore
                      ? 'Loading more...'
                      : loadMoreError
                        ? 'Retry loading more'
                        : 'Load more'}
                  </span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </section>
    </AppShell>
  );
}
