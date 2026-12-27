import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { ChannelStatus, OwnerVote, VideoDoc } from '@/lib/types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
  const limitParam = Number(searchParams.get('limit') || '30');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, limitParam), 100) : 30;
  const offsetParam = Number(searchParams.get('offset') || '0');
  const offset = Number.isFinite(offsetParam) ? Math.max(0, Math.floor(offsetParam)) : 0;

  const filter: Record<string, unknown> = {};
  if (niche && niche !== 'all') {
    filter.niche = niche;
  }
  if (status && status !== 'all' && ['tracking', 'rejected', 'alerted'].includes(status)) {
    filter.status = status;
  }
  if (dateRange === '24h' || dateRange === '7d' || dateRange === '30d') {
    const hours = dateRange === '24h' ? 24 : dateRange === '7d' ? 24 * 7 : 24 * 30;
    const cutoff = new Date(Date.now() - hours * 3600_000);
    filter.$or = [{ published_at: { $gte: cutoff } }, { first_seen_at: { $gte: cutoff } }];
  }
  if (queryText) {
    const safeRegex = new RegExp(escapeRegex(queryText), 'i');
    const searchClause = [
      { title: safeRegex },
      { channel_title: safeRegex },
      { finding_keyword: safeRegex },
      { topic: safeRegex },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClause }];
      delete filter.$or;
    } else {
      filter.$or = searchClause;
    }
  }

  try {
    const db = await getDb();
    const sortSpec: Record<string, 1 | -1> =
      sort === 'rising'
        ? { 'score_details.views_per_hour': -1, published_at: -1, first_seen_at: -1, _id: -1 }
        : { published_at: -1, first_seen_at: -1, _id: -1 };

    const [rawVideos, total, nicheList, feedbackDocs] = await Promise.all([
      db.collection('videos').find(filter).sort(sortSpec).skip(offset).limit(limit).toArray(),
      db.collection('videos').countDocuments(filter),
      db.collection('niches').find({}, { projection: { key: 1, name: 1 } }).toArray(),
      db
        .collection('feedback')
        .find({ action: { $in: ['like', 'dislike', 'made'] } })
        .toArray(),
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

    const feedbackVoteMap = new Map<string, OwnerVote>();
    for (const fb of feedbackDocs) {
      if (
        typeof fb.video_id === 'string' &&
        (fb.action === 'like' || fb.action === 'dislike' || fb.action === 'made')
      ) {
        feedbackVoteMap.set(fb.video_id, fb.action);
      }
    }

    const distinctVideoNiches = await db.collection('videos').distinct('niche');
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
        owner_vote: resolvedVote,
        channel_status: (ch?.status as ChannelStatus | undefined) ?? null,
        channel_subscriber_count:
          typeof ch?.subscriber_count === 'number' ? ch.subscriber_count : null,
        channel_handle: typeof ch?.handle === 'string' ? ch.handle : null,
      };
    });

    const niches = Array.from(nicheOptionsMap.entries()).map(([key, name]) => ({ key, name }));
    const hasMore = offset + rawVideos.length < total;
    return NextResponse.json({ dbConfigured: true, videos, niches, total, hasMore });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch videos' },
      { status: 500 }
    );
  }
}
