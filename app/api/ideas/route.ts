import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { extractYouTubeVideoId, isSafeExternalUrl, toIsoString } from '@/lib/format';
import type { IdeaDoc, IdeaStage } from '@/lib/types';

export async function GET(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { dbConfigured: false, error: 'MONGODB_URI is not configured.' },
      { status: 503 }
    );
  }

  try {
    const db = await getDb();
    const docs = await db.collection('ideas').find({}).sort({ updated_at: -1 }).toArray();

    const ideas: IdeaDoc[] = docs.map((d) => ({
      _id: String(d._id),
      video_id: typeof d.video_id === 'string' ? d.video_id : null,
      link: typeof d.link === 'string' ? d.link : '',
      title_snapshot: typeof d.title_snapshot === 'string' ? d.title_snapshot : null,
      stage: (['saved', 'researching', 'scripting', 'published'].includes(String(d.stage))
        ? d.stage
        : 'saved') as IdeaStage,
      hook: typeof d.hook === 'string' ? d.hook : '',
      angle: typeof d.angle === 'string' ? d.angle : '',
      notes: typeof d.notes === 'string' ? d.notes : '',
      fact_check_sources: Array.isArray(d.fact_check_sources)
        ? d.fact_check_sources.filter((x): x is string => typeof x === 'string')
        : [],
      owner_video_url: typeof d.owner_video_url === 'string' ? d.owner_video_url : '',
      created_at: toIsoString(d.created_at) || new Date().toISOString(),
      updated_at: toIsoString(d.updated_at) || new Date().toISOString(),
    }));

    return NextResponse.json({ dbConfigured: true, ideas });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load ideas' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const rawLink = typeof body.link === 'string' ? body.link.trim() : '';
  const videoId =
    typeof body.video_id === 'string' && body.video_id.trim()
      ? body.video_id.trim()
      : rawLink
        ? extractYouTubeVideoId(rawLink)
        : null;
  const link = rawLink || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : '');

  if (link && !isSafeExternalUrl(link)) {
    return NextResponse.json({ error: 'Link must be a valid HTTP/HTTPS URL.' }, { status: 400 });
  }

  const ownerVideoUrl =
    typeof body.owner_video_url === 'string' ? body.owner_video_url.trim() : '';
  if (ownerVideoUrl && !isSafeExternalUrl(ownerVideoUrl)) {
    return NextResponse.json(
      { error: 'Published video URL must be a valid HTTP/HTTPS URL.' },
      { status: 400 }
    );
  }

  const stage: IdeaStage = ['saved', 'researching', 'scripting', 'published'].includes(
    String(body.stage)
  )
    ? (body.stage as IdeaStage)
    : 'saved';

  const titleSnapshot =
    typeof body.title_snapshot === 'string' ? body.title_snapshot.trim() : null;
  const hook = typeof body.hook === 'string' ? body.hook.trim() : '';
  const angle = typeof body.angle === 'string' ? body.angle.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  const factCheckSources = Array.isArray(body.fact_check_sources)
    ? body.fact_check_sources
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim())
        .filter(Boolean)
    : [];

  if (!titleSnapshot && !link && !hook && !notes) {
    return NextResponse.json(
      { error: 'Provide a title, link, hook, or notes for the idea.' },
      { status: 400 }
    );
  }

  try {
    const db = await getDb();
    const now = new Date();

    if (videoId) {
      const existing = await db.collection('ideas').findOne({ video_id: videoId });
      if (existing) {
        return NextResponse.json({
          ok: true,
          alreadyExists: true,
          idea: {
            _id: String(existing._id),
            video_id: existing.video_id ?? null,
            link: existing.link ?? '',
            title_snapshot: existing.title_snapshot ?? null,
            stage: existing.stage ?? 'saved',
            hook: existing.hook ?? '',
            angle: existing.angle ?? '',
            notes: existing.notes ?? '',
            fact_check_sources: existing.fact_check_sources ?? [],
            owner_video_url: existing.owner_video_url ?? '',
            created_at: toIsoString(existing.created_at) || now.toISOString(),
            updated_at: toIsoString(existing.updated_at) || now.toISOString(),
          },
        });
      }
    }

    const doc = {
      video_id: videoId,
      link,
      title_snapshot: titleSnapshot,
      stage,
      hook,
      angle,
      notes,
      fact_check_sources: factCheckSources,
      owner_video_url: ownerVideoUrl,
      created_at: now,
      updated_at: now,
    };

    const res = await db.collection('ideas').insertOne(doc);
    return NextResponse.json(
      {
        ok: true,
        idea: {
          ...doc,
          _id: String(res.insertedId),
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create idea' },
      { status: 500 }
    );
  }
}
