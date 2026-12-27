import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ videoId: string }> }
) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { videoId } = await context.params;
  if (!videoId || !/^[a-zA-Z0-9_-]{6,32}$/.test(videoId)) {
    return NextResponse.json({ error: 'Invalid video ID' }, { status: 400 });
  }

  let body: { action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const action = body.action;
  if (
    action !== 'like' &&
    action !== 'dislike' &&
    action !== 'made' &&
    action !== null
  ) {
    return NextResponse.json({ error: 'Invalid feedback action' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const video = await db.collection('videos').findOne({ video_id: videoId });
    if (!video) {
      return NextResponse.json({ error: 'Video not found' }, { status: 404 });
    }

    const channelId = typeof video.channel_id === 'string' ? video.channel_id : null;
    const niche = typeof video.niche === 'string' ? video.niche : null;
    const now = new Date();

    const existingVote = await db
      .collection('feedback')
      .findOne({ video_id: videoId, action: { $in: ['like', 'dislike', 'made'] } });
    const previousVote = existingVote?.action || video.owner_vote || null;
    const wasUseful = previousVote === 'like' || previousVote === 'made';

    if (action === null) {
      await db
        .collection('feedback')
        .deleteMany({ video_id: videoId, action: { $in: ['like', 'dislike', 'made'] } });
      await db
        .collection('videos')
        .updateOne({ video_id: videoId }, { $set: { owner_vote: null } });

      if (channelId && wasUseful) {
        await db.collection('channels').updateOne(
          { channel_id: channelId, useful_video_count: { $gt: 0 } },
          { $inc: { useful_video_count: -1 } }
        );
      }

      return NextResponse.json({ ok: true, owner_vote: null });
    }

    await db.collection('feedback').updateOne(
      { video_id: videoId, action: { $in: ['like', 'dislike', 'made'] } },
      {
        $set: {
          video_id: videoId,
          channel_id: channelId,
          niche,
          action,
          user: 'owner',
          chat_id: null,
          source: 'web',
          updated_at: now,
        },
        $setOnInsert: { created_at: now },
      },
      { upsert: true }
    );

    await db
      .collection('videos')
      .updateOne({ video_id: videoId }, { $set: { owner_vote: action } });

    const isNowUseful = action === 'like' || action === 'made';
    if (channelId) {
      if (isNowUseful && !wasUseful) {
        const ch = await db.collection('channels').findOneAndUpdate(
          { channel_id: channelId },
          {
            $inc: { useful_video_count: 1 },
            $setOnInsert: {
              channel_id: channelId,
              title: typeof video.channel_title === 'string' ? video.channel_title : null,
              handle: null,
              niche,
              status: 'candidate',
              subscriber_count: null,
              video_count: null,
              recent_median_views: null,
              channel_created_at: null,
            },
          },
          { upsert: true, returnDocument: 'after' }
        );
        if (
          ch &&
          ch.status === 'candidate' &&
          typeof ch.useful_video_count === 'number' &&
          ch.useful_video_count >= 2
        ) {
          await db
            .collection('channels')
            .updateOne({ channel_id: channelId }, { $set: { status: 'watched' } });
        }
      } else if (!isNowUseful && wasUseful) {
        await db.collection('channels').updateOne(
          { channel_id: channelId, useful_video_count: { $gt: 0 } },
          { $inc: { useful_video_count: -1 } }
        );
      }
    }

    return NextResponse.json({ ok: true, owner_vote: action });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save feedback' },
      { status: 500 }
    );
  }
}
