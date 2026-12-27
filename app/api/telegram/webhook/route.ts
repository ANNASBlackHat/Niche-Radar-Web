import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb, isMongoConfigured } from '@/lib/mongodb';

function verifySecretToken(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function answerCallbackQuery(callbackQueryId: string, text: string) {
  const token = process.env.TELEGRAM_TOKEN?.trim();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
      }),
    });
  } catch {
    // Non-fatal; Telegram still receives HTTP 200
  }
}

export async function POST(req: NextRequest) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const providedSecret = req.headers.get('x-telegram-bot-api-secret-token');

  if (!verifySecretToken(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let update: {
    callback_query?: {
      id: string;
      data?: string;
      from?: { username?: string; id?: number };
      message?: { chat?: { id?: number } };
    };
  };

  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  const callbackQuery = update.callback_query;
  if (!callbackQuery || typeof callbackQuery.data !== 'string') {
    return NextResponse.json({ ok: true });
  }

  const match = /^yr:(like|dislike|made|fav_ch|blk_ch):(.+)$/.exec(callbackQuery.data);
  if (!match) {
    await answerCallbackQuery(callbackQuery.id, 'Unsupported action');
    return NextResponse.json({ ok: true });
  }

  const action = match[1] as 'like' | 'dislike' | 'made' | 'fav_ch' | 'blk_ch';
  const token = match[2];

  if (!isMongoConfigured()) {
    await answerCallbackQuery(callbackQuery.id, 'Database unavailable');
    return NextResponse.json({ ok: true });
  }

  const db = await getDb();
  const tokenDoc = await db.collection('callback_tokens').findOne({ token });
  if (!tokenDoc) {
    await answerCallbackQuery(callbackQuery.id, 'Token expired or unknown');
    return NextResponse.json({ ok: true });
  }

  const videoId = typeof tokenDoc.video_id === 'string' ? tokenDoc.video_id : null;
  const channelId = typeof tokenDoc.channel_id === 'string' ? tokenDoc.channel_id : null;
  const niche = typeof tokenDoc.niche === 'string' ? tokenDoc.niche : null;
  const user =
    callbackQuery.from?.username ||
    (callbackQuery.from?.id ? String(callbackQuery.from.id) : null);
  const chatId = callbackQuery.message?.chat?.id
    ? String(callbackQuery.message.chat.id)
    : null;

  const now = new Date();

  if (action === 'like' || action === 'dislike' || action === 'made') {
    if (videoId) {
      const existingVote = await db
        .collection('feedback')
        .findOne({ video_id: videoId, action: { $in: ['like', 'dislike', 'made'] } });

      await db.collection('feedback').updateOne(
        { video_id: videoId, action: { $in: ['like', 'dislike', 'made'] } },
        {
          $set: {
            video_id: videoId,
            channel_id: channelId,
            niche,
            action,
            user,
            chat_id: chatId,
            source: 'telegram',
            updated_at: now,
          },
          $setOnInsert: { created_at: now },
        },
        { upsert: true }
      );

      await db
        .collection('videos')
        .updateOne({ video_id: videoId }, { $set: { owner_vote: action } });

      const wasUseful =
        existingVote?.action === 'like' || existingVote?.action === 'made';
      const isNowUseful = action === 'like' || action === 'made';

      if (channelId && isNowUseful && !wasUseful) {
        const chResult = await db.collection('channels').findOneAndUpdate(
          { channel_id: channelId },
          {
            $inc: { useful_video_count: 1 },
            $setOnInsert: {
              channel_id: channelId,
              title: null,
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
          chResult &&
          chResult.status === 'candidate' &&
          typeof chResult.useful_video_count === 'number' &&
          chResult.useful_video_count >= 2
        ) {
          await db
            .collection('channels')
            .updateOne({ channel_id: channelId }, { $set: { status: 'watched' } });
        }
      }
    }
  } else if (action === 'fav_ch' || action === 'blk_ch') {
    const newStatus = action === 'fav_ch' ? 'favorite' : 'blocked';
    if (videoId) {
      await db.collection('feedback').updateOne(
        { video_id: videoId, action: { $in: ['fav_ch', 'blk_ch'] } },
        {
          $set: {
            video_id: videoId,
            channel_id: channelId,
            niche,
            action,
            user,
            chat_id: chatId,
            source: 'telegram',
            updated_at: now,
          },
          $setOnInsert: { created_at: now },
        },
        { upsert: true }
      );
    }
    if (channelId) {
      await db.collection('channels').updateOne(
        { channel_id: channelId },
        {
          $set: { status: newStatus },
          $setOnInsert: {
            channel_id: channelId,
            title: null,
            handle: null,
            niche,
            subscriber_count: null,
            video_count: null,
            recent_median_views: null,
            useful_video_count: 0,
            channel_created_at: null,
          },
        },
        { upsert: true }
      );
    }
  }

  await answerCallbackQuery(callbackQuery.id, `Recorded: ${action}`);
  return NextResponse.json({ ok: true });
}
