import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { TopicGroup, VideoDoc } from '@/lib/types';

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

  const filter: Record<string, unknown> = {};
  if (niche && niche !== 'all') {
    filter.niche = niche;
  }

  try {
    const db = await getDb();
    const [videosRaw, topicsMeta] = await Promise.all([
      db
        .collection('videos')
        .find(filter)
        .sort({ published_at: -1, first_seen_at: -1 })
        .limit(300)
        .toArray(),
      db.collection('topics').find(filter).toArray(),
    ]);

    const topicMetaMap = new Map<string, { rising?: boolean }>();
    for (const t of topicsMeta) {
      if (typeof t.name === 'string') {
        topicMetaMap.set(t.name.toLowerCase(), { rising: Boolean(t.rising) });
      } else if (typeof t.topic === 'string') {
        topicMetaMap.set(t.topic.toLowerCase(), { rising: Boolean(t.rising) });
      }
    }

    const groups = new Map<
      string,
      {
        topic: string;
        niche: string | null;
        channels: Set<string>;
        vphValues: number[];
        videos: VideoDoc[];
      }
    >();

    for (const v of videosRaw) {
      const topicLabel =
        typeof v.topic === 'string' && v.topic.trim()
          ? v.topic.trim()
          : typeof v.finding_keyword === 'string' && v.finding_keyword.trim()
            ? v.finding_keyword.trim()
            : 'Unassigned topic';

      const key = `${topicLabel.toLowerCase()}::${typeof v.niche === 'string' ? v.niche : ''}`;
      let entry = groups.get(key);
      if (!entry) {
        entry = {
          topic: topicLabel,
          niche: typeof v.niche === 'string' ? v.niche : null,
          channels: new Set<string>(),
          vphValues: [],
          videos: [],
        };
        groups.set(key, entry);
      }

      if (typeof v.channel_id === 'string' && v.channel_id) {
        entry.channels.add(v.channel_id);
      } else if (typeof v.channel_title === 'string' && v.channel_title) {
        entry.channels.add(v.channel_title);
      }

      const vph =
        v.score_details && typeof v.score_details.views_per_hour === 'number'
          ? v.score_details.views_per_hour
          : null;
      if (vph !== null) {
        entry.vphValues.push(vph);
      }

      entry.videos.push({
        _id: String(v._id),
        video_id: String(v.video_id),
        title: typeof v.title === 'string' ? v.title : null,
        description: null,
        channel_id: typeof v.channel_id === 'string' ? v.channel_id : null,
        channel_title: typeof v.channel_title === 'string' ? v.channel_title : null,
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
        topic: typeof v.topic === 'string' ? v.topic : null,
        score_details: v.score_details ?? null,
        owner_vote:
          v.owner_vote === 'like' || v.owner_vote === 'dislike' || v.owner_vote === 'made'
            ? v.owner_vote
            : null,
      });
    }

    const recentCutoff = Date.now() - 48 * 3600_000;
    const topics: TopicGroup[] = Array.from(groups.values()).map((g) => {
      const avgVph = g.vphValues.length
        ? g.vphValues.reduce((a, b) => a + b, 0) / g.vphValues.length
        : null;
      const maxVph = g.vphValues.length ? Math.max(...g.vphValues) : null;
      const meta = topicMetaMap.get(g.topic.toLowerCase());
      const recentCount = g.videos.filter((vid) => {
        const dt = vid.published_at || vid.first_seen_at;
        return new Date(dt).getTime() >= recentCutoff;
      }).length;
      const rising =
        meta?.rising !== undefined
          ? meta.rising
          : (g.channels.size >= 2 && recentCount >= 2) || (maxVph !== null && maxVph >= 250);

      return {
        topic: g.topic,
        niche: g.niche,
        video_count: g.videos.length,
        channel_count: g.channels.size,
        rising,
        avg_views_per_hour: avgVph !== null ? Math.round(avgVph) : null,
        max_views_per_hour: maxVph !== null ? Math.round(maxVph) : null,
        videos: g.videos,
      };
    });

    topics.sort((a, b) => {
      if (a.rising !== b.rising) return a.rising ? -1 : 1;
      if (b.channel_count !== a.channel_count) return b.channel_count - a.channel_count;
      return b.video_count - a.video_count;
    });

    return NextResponse.json({ dbConfigured: true, topics });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to group topics' },
      { status: 500 }
    );
  }
}
