import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { getGeminiClient, isGeminiConfigured } from '@/lib/gemini';

export async function POST(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }
  if (!isGeminiConfigured()) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured in server secrets.' },
      { status: 503 }
    );
  }

  let body: { nicheKey?: unknown; sentence?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const nicheKey = typeof body.nicheKey === 'string' ? body.nicheKey.trim() : '';
  const sentence = typeof body.sentence === 'string' ? body.sentence.trim() : '';

  if (!sentence) {
    return NextResponse.json(
      { error: 'Provide a niche sentence to preview.' },
      { status: 400 }
    );
  }

  try {
    const db = await getDb();
    const filter: Record<string, unknown> = {};
    if (nicheKey && nicheKey !== 'all') {
      filter.niche = nicheKey;
    }

    let recentVideos = await db
      .collection('videos')
      .find(filter)
      .sort({ published_at: -1, first_seen_at: -1 })
      .limit(18)
      .toArray();

    if (recentVideos.length === 0 && nicheKey) {
      recentVideos = await db
        .collection('videos')
        .find({})
        .sort({ published_at: -1, first_seen_at: -1 })
        .limit(18)
        .toArray();
    }

    if (recentVideos.length === 0) {
      return NextResponse.json({
        results: [],
        message: 'No stored recent videos found in MongoDB to evaluate yet.',
      });
    }

    const candidates = recentVideos.map((v) => ({
      video_id: String(v.video_id),
      title: typeof v.title === 'string' ? v.title : '(untitled)',
      channel_title: typeof v.channel_title === 'string' ? v.channel_title : 'Unknown channel',
      topic: typeof v.topic === 'string' ? v.topic : null,
      description_excerpt:
        typeof v.description === 'string' ? v.description.slice(0, 220) : '',
      current_status: typeof v.status === 'string' ? v.status : 'tracking',
    }));

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'You evaluate whether YouTube video candidates match a target niche description. Return concise, objective pass/fail judgments for each video_id.',
      input: JSON.stringify({
        niche_sentence: sentence,
        videos: candidates,
      }),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            evaluations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  video_id: { type: 'string' },
                  passes: { type: 'boolean' },
                  rationale: { type: 'string' },
                },
                required: ['video_id', 'passes', 'rationale'],
              },
            },
          },
          required: ['evaluations'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{"evaluations":[]}';
    const parsed = JSON.parse(rawText) as {
      evaluations?: Array<{ video_id: string; passes: boolean; rationale: string }>;
    };

    const evalMap = new Map<string, { passes: boolean; rationale: string }>();
    for (const item of parsed.evaluations ?? []) {
      evalMap.set(item.video_id, { passes: item.passes, rationale: item.rationale });
    }

    const results = candidates.map((c) => {
      const ev = evalMap.get(c.video_id);
      return {
        video_id: c.video_id,
        title: c.title,
        channel_title: c.channel_title,
        current_status: c.current_status,
        passes: ev ? ev.passes : false,
        rationale: ev ? ev.rationale : 'Not evaluated by model.',
      };
    });

    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gemini preview failed' },
      { status: 500 }
    );
  }
}
