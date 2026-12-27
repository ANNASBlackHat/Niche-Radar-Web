import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ channelId: string }> }
) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { channelId } = await context.params;
  if (!channelId || !/^[a-zA-Z0-9_-]{4,64}$/.test(channelId)) {
    return NextResponse.json({ error: 'Invalid channel ID' }, { status: 400 });
  }

  let body: { status?: unknown; title?: unknown; niche?: unknown; video_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const status = body.status;
  if (
    status !== 'candidate' &&
    status !== 'watched' &&
    status !== 'favorite' &&
    status !== 'blocked'
  ) {
    return NextResponse.json({ error: 'Invalid channel status' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const now = new Date();

    await db.collection('channels').updateOne(
      { channel_id: channelId },
      {
        $set: { status },
        $setOnInsert: {
          channel_id: channelId,
          title: typeof body.title === 'string' ? body.title : null,
          handle: null,
          niche: typeof body.niche === 'string' ? body.niche : null,
          subscriber_count: null,
          video_count: null,
          recent_median_views: null,
          useful_video_count: 0,
          channel_created_at: null,
        },
      },
      { upsert: true }
    );

    if (
      typeof body.video_id === 'string' &&
      (status === 'favorite' || status === 'blocked')
    ) {
      const fbAction = status === 'favorite' ? 'fav_ch' : 'blk_ch';
      await db.collection('feedback').updateOne(
        { video_id: body.video_id, action: { $in: ['fav_ch', 'blk_ch'] } },
        {
          $set: {
            video_id: body.video_id,
            channel_id: channelId,
            niche: typeof body.niche === 'string' ? body.niche : null,
            action: fbAction,
            user: 'owner',
            chat_id: null,
            source: 'web',
            updated_at: now,
          },
          $setOnInsert: { created_at: now },
        },
        { upsert: true }
      );
    }

    return NextResponse.json({ ok: true, channel_id: channelId, status });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update channel' },
      { status: 500 }
    );
  }
}
