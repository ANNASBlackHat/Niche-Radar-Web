import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { ChannelDoc, ChannelStatus } from '@/lib/types';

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

  const filter: Record<string, unknown> = {};
  if (niche && niche !== 'all') {
    filter.niche = niche;
  }
  if (
    status &&
    status !== 'all' &&
    ['candidate', 'watched', 'favorite', 'blocked'].includes(status)
  ) {
    filter.status = status;
  }

  try {
    const db = await getDb();
    const docs = await db
      .collection('channels')
      .find(filter)
      .sort({ useful_video_count: -1, subscriber_count: -1 })
      .limit(200)
      .toArray();

    const channels: ChannelDoc[] = docs.map((c) => ({
      _id: String(c._id),
      channel_id: String(c.channel_id),
      title: typeof c.title === 'string' ? c.title : null,
      handle: typeof c.handle === 'string' ? c.handle : null,
      niche: typeof c.niche === 'string' ? c.niche : null,
      status: (['candidate', 'watched', 'favorite', 'blocked'].includes(String(c.status))
        ? c.status
        : 'candidate') as ChannelStatus,
      subscriber_count: typeof c.subscriber_count === 'number' ? c.subscriber_count : null,
      video_count: typeof c.video_count === 'number' ? c.video_count : null,
      recent_median_views:
        typeof c.recent_median_views === 'number' ? c.recent_median_views : null,
      useful_video_count:
        typeof c.useful_video_count === 'number' ? c.useful_video_count : null,
      channel_created_at: toIsoString(c.channel_created_at),
      api_stats_fetched_at: toIsoString(c.api_stats_fetched_at),
      api_stats_expires_at: toIsoString(c.api_stats_expires_at),
    }));

    return NextResponse.json({ dbConfigured: true, channels });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load channels' },
      { status: 500 }
    );
  }
}
