import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { ChannelStatus, KeywordOrigin, OwnerVote, VideoDoc } from '@/lib/types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectReuploadSuspect(v: Record<string, unknown>): boolean {
  if (v.reupload_suspect === true || v.is_reupload_suspect === true) return true;
  const sd =
    v.score_details && typeof v.score_details === 'object'
      ? (v.score_details as Record<string, unknown>)
      : null;
  if (sd && (sd.reupload_suspect === true || sd.is_reupload_suspect === true)) return true;
  if (typeof v.reason === 'string' && /re-?upload/i.test(v.reason)) return true;
  if (Array.isArray(v.filter_checks)) {
    for (const item of v.filter_checks) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).rule === 'string' &&
        /re-?upload/i.test((item as Record<string, unknown>).rule as string) &&
        (item as Record<string, unknown>).passed === false
      ) {
        return true;
      }
    }
  } else if (v.filter_checks && typeof v.filter_checks === 'object') {
    const fc = v.filter_checks as Record<string, unknown>;
    if (
      fc.reupload_suspect === true ||
      fc.reupload === false ||
      fc.not_reupload === false ||
      fc.reupload_check === false ||
      fc.non_reupload === false
    ) {
      return true;
    }
  }
  return false;
}

export async function GET(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { dbConfigured: false, error: 'MONGODB_URI is not configured.' },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const niche = searchParams.get('niche')?.trim() || '';
  const status = searchParams.get('status')?.trim() || '';
  const dateRange = searchParams.get('dateRange')?.trim() || '';
  const sort = searchParams.get('sort')?.trim() || 'newest';
  const queryText = searchParams.get('q')?.trim() || '';

  const vote = searchParams.get('vote')?.trim() || '';
  const hideReuploads = searchParams.get('hideReuploads') === 'true';
  const channelTier = searchParams.get('channelTier')?.trim() || '';
  const channelStatus = searchParams.get('channelStatus')?.trim() || '';
  const origin = searchParams.get('origin')?.trim() || '';
  const keyword = searchParams.get('keyword')?.trim() || '';
  const nearMiss = searchParams.get('nearMiss') === 'true';
  const minRatioRaw = searchParams.get('minRatio')?.trim() || '';
  const minRatio = minRatioRaw ? Number(minRatioRaw) : NaN;
  const minViewsRaw = searchParams.get('minViews')?.trim() || '';
  const minViews = minViewsRaw ? Number(minViewsRaw) : NaN;
  const duration = searchParams.get('duration')?.trim() || '';
  const source = searchParams.get('source')?.trim() || '';

  const limitParam = Number(searchParams.get('limit') || '30');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, limitParam), 100) : 30;
  const offsetParam = Number(searchParams.get('offset') || '0');
  const offset = Number.isFinite(offsetParam) ? Math.max(0, Math.floor(offsetParam)) : 0;

  try {
    const db = await getDb();

    const [nicheList, feedbackDocs, keywordDocs, distinctVideoNiches, distinctFindingKeywords] =
      await Promise.all([
        db.collection('niches').find({}, { projection: { key: 1, name: 1 } }).toArray(),
        db
          .collection('feedback')
          .find({ action: { $in: ['like', 'dislike', 'made'] } })
          .toArray(),
        db
          .collection('keywords')
          .find({}, { projection: { niche: 1, term: 1, origin: 1 } })
          .toArray(),
        db.collection('videos').distinct('niche'),
        db.collection('videos').distinct('finding_keyword'),
      ]);

    const feedbackVoteMap = new Map<string, OwnerVote>();
    const votedVideoIds: string[] = [];
    const feedbackIdsByVote = new Map<'like' | 'dislike' | 'made', string[]>([
      ['like', []],
      ['dislike', []],
      ['made', []],
    ]);

    for (const fb of feedbackDocs) {
      if (
        typeof fb.video_id === 'string' &&
        (fb.action === 'like' || fb.action === 'dislike' || fb.action === 'made')
      ) {
        feedbackVoteMap.set(fb.video_id, fb.action);
        votedVideoIds.push(fb.video_id);
        feedbackIdsByVote.get(fb.action)?.push(fb.video_id);
      }
    }

    const nicheOptionsMap = new Map<string, string>();
    for (const n of nicheList) {
      if (typeof n.key === 'string') {
        nicheOptionsMap.set(n.key, typeof n.name === 'string' && n.name ? n.name : n.key);
      }
    }
    for (const nKey of distinctVideoNiches) {
      if (typeof nKey === 'string' && nKey && !nicheOptionsMap.has(nKey)) {
        nicheOptionsMap.set(nKey, nKey);
      }
    }
    const niches = Array.from(nicheOptionsMap.entries()).map(([key, name]) => ({ key, name }));

    const keywordOriginMap = new Map<string, KeywordOrigin | null>();
    const originPriority: Record<string, number> = { seed: 3, llm: 2, algorithm: 1 };
    for (const kw of keywordDocs) {
      if (typeof kw.term !== 'string' || !kw.term.trim()) continue;
      if (niche && niche !== 'all' && kw.niche && kw.niche !== niche) continue;
      const kwOrigin =
        kw.origin === 'seed' || kw.origin === 'algorithm' || kw.origin === 'llm'
          ? (kw.origin as KeywordOrigin)
          : null;
      const existing = keywordOriginMap.get(kw.term);
      if (
        existing === undefined ||
        (kwOrigin && (!existing || originPriority[kwOrigin] > originPriority[existing]))
      ) {
        keywordOriginMap.set(kw.term, kwOrigin);
      }
    }
    for (const term of distinctFindingKeywords) {
      if (typeof term === 'string' && term.trim() && !keywordOriginMap.has(term)) {
        keywordOriginMap.set(term, null);
      }
    }
    const keywords = Array.from(keywordOriginMap.entries())
      .map(([term, kwOrigin]) => ({ term, origin: kwOrigin }))
      .sort((a, b) => a.term.localeCompare(b.term));

    const andClauses: Record<string, unknown>[] = [];
    let emptyShortCircuit = false;

    if (niche && niche !== 'all') {
      andClauses.push({ niche });
    }
    if (status && status !== 'all' && ['tracking', 'rejected', 'alerted'].includes(status)) {
      andClauses.push({ status });
    }
    if (dateRange === '24h' || dateRange === '7d' || dateRange === '30d') {
      const hours = dateRange === '24h' ? 24 : dateRange === '7d' ? 24 * 7 : 24 * 30;
      const cutoff = new Date(Date.now() - hours * 3600_000);
      andClauses.push({
        $or: [{ published_at: { $gte: cutoff } }, { first_seen_at: { $gte: cutoff } }],
      });
    }
    if (queryText) {
      const safeRegex = new RegExp(escapeRegex(queryText), 'i');
      andClauses.push({
        $or: [
          { title: safeRegex },
          { channel_title: safeRegex },
          { finding_keyword: safeRegex },
          { topic: safeRegex },
        ],
      });
    }

    // 1. Vote / Unreviewed triage filter
    if (vote === 'unreviewed') {
      andClauses.push({
        $or: [{ owner_vote: null }, { owner_vote: { $exists: false } }],
      });
      if (votedVideoIds.length > 0) {
        andClauses.push({ video_id: { $nin: votedVideoIds } });
      }
    } else if (vote === 'like' || vote === 'dislike' || vote === 'made') {
      const fbIds = feedbackIdsByVote.get(vote) || [];
      andClauses.push(
        fbIds.length > 0
          ? { $or: [{ owner_vote: vote }, { video_id: { $in: fbIds } }] }
          : { owner_vote: vote }
      );
    }

    // 2. Hide re-upload suspects
    if (hideReuploads) {
      andClauses.push({
        $nor: [
          { reupload_suspect: true },
          { is_reupload_suspect: true },
          { 'score_details.reupload_suspect': true },
          { 'score_details.is_reupload_suspect': true },
          { 'filter_checks.reupload_suspect': true },
          { 'filter_checks.reupload': false },
          { 'filter_checks.not_reupload': false },
          { 'filter_checks.reupload_check': false },
          { 'filter_checks.non_reupload': false },
          { reason: /re-?upload/i },
          { filter_checks: { $elemMatch: { rule: /re-?upload/i, passed: false } } },
        ],
      });
    }

    // 3 & 4. Channel Size Tier & Channel Status (joined via channels collection)
    const hasTier = ['small', 'medium', 'large', 'new'].includes(channelTier);
    const hasChStatus = ['candidate', 'watched', 'favorite', 'blocked'].includes(channelStatus);
    if (hasTier || hasChStatus) {
      const channelFilter: Record<string, unknown> = {};
      if (hasChStatus) {
        channelFilter.status = channelStatus;
      }
      if (channelTier === 'small') {
        channelFilter.subscriber_count = { $gte: 0, $lt: 10_000 };
      } else if (channelTier === 'medium') {
        channelFilter.subscriber_count = { $gte: 10_000, $lte: 100_000 };
      } else if (channelTier === 'large') {
        channelFilter.subscriber_count = { $gt: 100_000 };
      } else if (channelTier === 'new') {
        const cutoff60d = new Date(Date.now() - 60 * 86_400_000);
        channelFilter.channel_created_at = { $gte: cutoff60d };
      }

      const matchingChannels = await db
        .collection('channels')
        .find(channelFilter, { projection: { channel_id: 1 } })
        .toArray();
      const matchingChannelIds = matchingChannels
        .map((c) => c.channel_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      if (matchingChannelIds.length === 0) {
        emptyShortCircuit = true;
      } else {
        andClauses.push({ channel_id: { $in: matchingChannelIds } });
      }
    }

    // 5. Keyword / Origin filter
    if (origin === 'seed' || origin === 'algorithm' || origin === 'llm') {
      const originTerms = Array.from(
        new Set(
          keywordDocs
            .filter((kw) => {
              if (kw.origin !== origin || typeof kw.term !== 'string') return false;
              if (niche && niche !== 'all' && kw.niche && kw.niche !== niche) return false;
              return true;
            })
            .map((kw) => kw.term as string)
        )
      );
      if (originTerms.length === 0) {
        emptyShortCircuit = true;
      } else if (keyword) {
        if (!originTerms.includes(keyword)) {
          emptyShortCircuit = true;
        } else {
          andClauses.push({ finding_keyword: keyword });
        }
      } else {
        andClauses.push({ finding_keyword: { $in: originTerms } });
      }
    } else if (keyword) {
      andClauses.push({ finding_keyword: keyword });
    }

    // 6. Near-misses only
    if (nearMiss) {
      andClauses.push({ 'score_details.near_miss': true });
    }

    // 7. Outlier Velocity, Total Views, Duration & Discovery Source
    if (Number.isFinite(minRatio) && minRatio > 0) {
      andClauses.push({ 'score_details.views_to_subs_ratio': { $gte: minRatio } });
    }
    if (Number.isFinite(minViews) && minViews > 0) {
      andClauses.push({ view_count: { $type: 'number', $gte: minViews } });
    }
    if (duration === '4-10') {
      andClauses.push({ duration_seconds: { $gte: 240, $lt: 600 } });
    } else if (duration === '10-20') {
      andClauses.push({ duration_seconds: { $gte: 600, $lt: 1200 } });
    } else if (duration === '20+') {
      andClauses.push({ duration_seconds: { $gte: 1200 } });
    }
    if (source === 'youtube_api' || source === 'rss') {
      andClauses.push({ source });
    }

    if (emptyShortCircuit) {
      return NextResponse.json({
        dbConfigured: true,
        videos: [],
        niches,
        keywords,
        total: 0,
        hasMore: false,
      });
    }

    const filter: Record<string, unknown> = andClauses.length > 0 ? { $and: andClauses } : {};
    const sortSpec: Record<string, 1 | -1> =
      sort === 'rising'
        ? { 'score_details.views_per_hour': -1, published_at: -1, first_seen_at: -1, _id: -1 }
        : sort === 'ratio'
          ? {
              'score_details.views_to_subs_ratio': -1,
              published_at: -1,
              first_seen_at: -1,
              _id: -1,
            }
          : sort === 'views'
            ? { view_count: -1, published_at: -1, first_seen_at: -1, _id: -1 }
            : { published_at: -1, first_seen_at: -1, _id: -1 };

    const [rawVideos, total] = await Promise.all([
      db.collection('videos').find(filter).sort(sortSpec).skip(offset).limit(limit).toArray(),
      db.collection('videos').countDocuments(filter),
    ]);

    const channelIds = Array.from(
      new Set(
        rawVideos
          .map((v) => v.channel_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    const channels = channelIds.length
      ? await db
          .collection('channels')
          .find({ channel_id: { $in: channelIds } })
          .toArray()
      : [];

    const channelMap = new Map<string, (typeof channels)[number]>();
    for (const ch of channels) {
      if (typeof ch.channel_id === 'string') {
        channelMap.set(ch.channel_id, ch);
      }
    }

    const videos: VideoDoc[] = rawVideos.map((v) => {
      const ch = typeof v.channel_id === 'string' ? channelMap.get(v.channel_id) : undefined;
      const resolvedVote: OwnerVote =
        v.owner_vote === 'like' || v.owner_vote === 'dislike' || v.owner_vote === 'made'
          ? v.owner_vote
          : feedbackVoteMap.get(String(v.video_id)) ?? null;

      return {
        _id: String(v._id),
        video_id: String(v.video_id),
        title: typeof v.title === 'string' ? v.title : null,
        description: typeof v.description === 'string' ? v.description : null,
        channel_id: typeof v.channel_id === 'string' ? v.channel_id : null,
        channel_title:
          typeof v.channel_title === 'string'
            ? v.channel_title
            : typeof ch?.title === 'string'
              ? ch.title
              : null,
        published_at: toIsoString(v.published_at),
        first_seen_at: toIsoString(v.first_seen_at) || new Date().toISOString(),
        status:
          v.status === 'alerted' || v.status === 'rejected' || v.status === 'tracking'
            ? v.status
            : 'tracking',
        reason: typeof v.reason === 'string' ? v.reason : null,
        finding_keyword: typeof v.finding_keyword === 'string' ? v.finding_keyword : null,
        niche: typeof v.niche === 'string' ? v.niche : null,
        source: typeof v.source === 'string' ? v.source : null,
        thumbnail_url: typeof v.thumbnail_url === 'string' ? v.thumbnail_url : null,
        duration_seconds: typeof v.duration_seconds === 'number' ? v.duration_seconds : null,
        made_for_kids: typeof v.made_for_kids === 'boolean' ? v.made_for_kids : null,
        view_count: typeof v.view_count === 'number' ? v.view_count : null,
        like_count: typeof v.like_count === 'number' ? v.like_count : null,
        comment_count: typeof v.comment_count === 'number' ? v.comment_count : null,
        api_stats_source: typeof v.api_stats_source === 'string' ? v.api_stats_source : null,
        api_stats_fetched_at: toIsoString(v.api_stats_fetched_at),
        api_stats_expires_at: toIsoString(v.api_stats_expires_at),
        topic: typeof v.topic === 'string' ? v.topic : null,
        filter_checks: v.filter_checks ?? null,
        score_details: v.score_details ?? null,
        reupload_suspect: detectReuploadSuspect(v as Record<string, unknown>),
        owner_vote: resolvedVote,
        channel_status: (ch?.status as ChannelStatus | undefined) ?? null,
        channel_subscriber_count:
          typeof ch?.subscriber_count === 'number' ? ch.subscriber_count : null,
        channel_handle: typeof ch?.handle === 'string' ? ch.handle : null,
        channel_created_at: toIsoString(ch?.channel_created_at),
      };
    });

    const hasMore = offset + rawVideos.length < total;
    return NextResponse.json({ dbConfigured: true, videos, niches, keywords, total, hasMore });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch videos' },
      { status: 500 }
    );
  }
}
