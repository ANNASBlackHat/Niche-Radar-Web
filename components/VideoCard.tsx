'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Ban,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ExternalLink,
  Star,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatCompactNumber, formatRelativeAge } from '@/lib/format';
import type { ChannelStatus, OwnerVote, VideoDoc } from '@/lib/types';
import VideoThumbnail from './VideoThumbnail';

interface VideoCardProps {
  video: VideoDoc;
  onUpdated: (videoId: string, patch: Partial<VideoDoc>) => void;
}

export default function VideoCard({ video, onUpdated }: VideoCardProps) {
  const [whyOpen, setWhyOpen] = useState(false);
  const [savingVote, setSavingVote] = useState(false);
  const [savingChannel, setSavingChannel] = useState(false);
  const [savingIdea, setSavingIdea] = useState(false);
  const [ideaSaved, setIdeaSaved] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.video_id)}`;

  const handleVote = async (target: 'like' | 'dislike' | 'made') => {
    setActionError(null);
    setSavingVote(true);
    const nextVote: OwnerVote = video.owner_vote === target ? null : target;
    try {
      await apiFetch(`/api/videos/${encodeURIComponent(video.video_id)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ action: nextVote }),
      });
      onUpdated(video.video_id, { owner_vote: nextVote });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save vote.');
    } finally {
      setSavingVote(false);
    }
  };

  const handleChannelStatus = async (targetStatus: ChannelStatus) => {
    if (!video.channel_id) return;
    setActionError(null);
    setSavingChannel(true);
    const nextStatus: ChannelStatus =
      video.channel_status === targetStatus ? 'watched' : targetStatus;
    try {
      await apiFetch(`/api/channels/${encodeURIComponent(video.channel_id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          title: video.channel_title,
          niche: video.niche,
          video_id: video.video_id,
        }),
      });
      onUpdated(video.video_id, { channel_status: nextStatus });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update channel.');
    } finally {
      setSavingChannel(false);
    }
  };

  const handleSaveAsIdea = async () => {
    setActionError(null);
    setSavingIdea(true);
    try {
      await apiFetch('/api/ideas', {
        method: 'POST',
        body: JSON.stringify({
          video_id: video.video_id,
          link: watchUrl,
          title_snapshot: video.title,
          stage: 'saved',
        }),
      });
      setIdeaSaved(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save idea.');
    } finally {
      setSavingIdea(false);
    }
  };

  const viewsText =
    video.view_count !== null && video.view_count !== undefined
      ? `${formatCompactNumber(video.view_count)} views`
      : 'Views expired';
  const subsText =
    video.channel_subscriber_count !== null && video.channel_subscriber_count !== undefined
      ? `${formatCompactNumber(video.channel_subscriber_count)} subs`
      : 'Subs —';
  const ageText = formatRelativeAge(
    video.published_at || video.first_seen_at,
    video.score_details?.age_hours
  );

  const normalizedChecks: Array<{ rule: string; passed: boolean; detail?: string | null }> =
    Array.isArray(video.filter_checks)
      ? video.filter_checks
      : video.filter_checks && typeof video.filter_checks === 'object'
        ? Object.entries(video.filter_checks).map(([rule, val]) => ({
            rule,
            passed: Boolean(val),
            detail: typeof val === 'string' ? val : null,
          }))
        : [];

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
        <VideoThumbnail
          src={video.thumbnail_url}
          alt={video.title || 'YouTube video thumbnail'}
          durationSeconds={video.duration_seconds}
        />

        <div className="flex-1 min-w-0 w-full">
          {/* Unboxed typographic metadata line (Zero-Pill Discipline) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {video.niche || 'General'}
            </span>
            {video.topic && (
              <>
                <span aria-hidden="true">·</span>
                <span>{video.topic}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span
              className={
                video.status === 'alerted'
                  ? 'font-medium text-emerald-700 dark:text-emerald-400'
                  : video.status === 'rejected'
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'font-medium text-amber-700 dark:text-amber-400'
              }
            >
              {video.status === 'alerted'
                ? 'Alerted'
                : video.status === 'rejected'
                  ? 'Rejected'
                  : 'Tracking'}
            </span>
            {video.score_details?.near_miss === true && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-sky-700 dark:text-sky-400">Near miss</span>
              </>
            )}
            {video.reupload_suspect === true && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-rose-700 dark:text-rose-400">
                  Re-upload suspect
                </span>
              </>
            )}
          </div>

          <h2 className="mt-1.5 text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline inline-flex items-start gap-1.5"
            >
              <span>{video.title || `Video ${video.video_id}`}</span>
              <ExternalLink
                className="w-3.5 h-3.5 shrink-0 mt-1 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
            </a>
          </h2>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {video.channel_title || 'Unknown channel'}
            </span>
            {video.channel_status && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                ({video.channel_status})
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>{subsText}</span>
            <span aria-hidden="true">·</span>
            <span>{ageText}</span>
            <span aria-hidden="true">·</span>
            <span>{viewsText}</span>
            {typeof video.score_details?.views_per_hour === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {formatCompactNumber(Math.round(video.score_details.views_per_hour))}/hr
                </span>
              </>
            )}
            {typeof video.score_details?.views_to_subs_ratio === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {video.score_details.views_to_subs_ratio.toFixed(1)}x subs
                </span>
              </>
            )}
          </div>

          {/* Action Row */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingVote}
              onClick={() => handleVote('like')}
              aria-pressed={video.owner_vote === 'like'}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors min-h-[40px] sm:min-h-[36px] whitespace-nowrap ${
                video.owner_vote === 'like'
                  ? 'border-emerald-700 dark:border-emerald-600 bg-emerald-700 dark:bg-emerald-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Useful</span>
            </button>

            <button
              type="button"
              disabled={savingVote}
              onClick={() => handleVote('made')}
              aria-pressed={video.owner_vote === 'made'}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors min-h-[40px] sm:min-h-[36px] whitespace-nowrap ${
                video.owner_vote === 'made'
                  ? 'border-sky-700 dark:border-sky-600 bg-sky-700 dark:bg-sky-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>I made this</span>
            </button>

            <button
              type="button"
              disabled={savingVote}
              onClick={() => handleVote('dislike')}
              aria-pressed={video.owner_vote === 'dislike'}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors min-h-[40px] sm:min-h-[36px] whitespace-nowrap ${
                video.owner_vote === 'dislike'
                  ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pass</span>
            </button>

            {ideaSaved ? (
              <Link
                href="/ideas"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 min-h-[40px] sm:min-h-[36px] whitespace-nowrap"
              >
                <Check
                  className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>In ideas</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={savingIdea}
                onClick={handleSaveAsIdea}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px] sm:min-h-[36px] whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingIdea ? 'Saving...' : 'Save as idea'}</span>
              </button>
            )}

            {video.channel_id && (
              <>
                <button
                  type="button"
                  disabled={savingChannel}
                  onClick={() => handleChannelStatus('favorite')}
                  aria-pressed={video.channel_status === 'favorite'}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors min-h-[40px] sm:min-h-[36px] whitespace-nowrap ${
                    video.channel_status === 'favorite'
                      ? 'border-amber-600 dark:border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {video.channel_status === 'favorite' ? 'Favorited' : 'Favorite channel'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={savingChannel}
                  onClick={() => handleChannelStatus('blocked')}
                  aria-pressed={video.channel_status === 'blocked'}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors min-h-[40px] sm:min-h-[36px] whitespace-nowrap ${
                    video.channel_status === 'blocked'
                      ? 'border-red-700 dark:border-red-500 bg-red-50 dark:bg-red-950/60 text-red-900 dark:text-red-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {video.channel_status === 'blocked' ? 'Blocked' : 'Block channel'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setWhyOpen((o) => !o)}
              aria-expanded={whyOpen}
              className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 py-2 px-2 min-h-[40px] sm:min-h-[36px] whitespace-nowrap"
            >
              <span>Why am I seeing this?</span>
              {whyOpen ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {actionError && (
            <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
              {actionError}
            </p>
          )}
        </div>
      </div>

      {/* Expandable Provenance & Filter Checks */}
      {whyOpen && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Discovery provenance
            </h3>
            <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
              <dt className="text-slate-500 dark:text-slate-400">Keyword / Trigger</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200">
                {video.finding_keyword || 'Channel upload / manual'}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">Source</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200">
                {video.source || '—'}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">Decision reason</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {video.reason || 'Pending rule evaluation'}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">Views / Subs</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                {typeof video.score_details?.views_to_subs_ratio === 'number'
                  ? `${video.score_details.views_to_subs_ratio.toFixed(2)}x`
                  : '—'}
              </dd>
            </dl>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Rule checks
            </h3>
            {normalizedChecks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No detailed filter check breakdown recorded on this document.
              </p>
            ) : (
              <ul className="space-y-1 text-xs">
                {normalizedChecks.map((check) => (
                  <li key={check.rule} className="flex items-center justify-between gap-2">
                    <span className="text-slate-700 dark:text-slate-300 font-mono">
                      {check.rule}
                    </span>
                    <span
                      className={`font-medium ${
                        check.passed
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {check.passed ? 'Pass' : 'Fail'}
                      {check.detail ? ` (${check.detail})` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
