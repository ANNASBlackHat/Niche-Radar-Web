import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { extractYouTubeVideoId, toIsoString } from '@/lib/format';
import type { JobDoc, JobStatus, JobType } from '@/lib/types';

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
    const docs = await db
      .collection('jobs')
      .find({})
      .sort({ created_at: -1 })
      .limit(25)
      .toArray();

    const jobs: JobDoc[] = docs.map((j) => ({
      _id: String(j._id),
      type: (j.type === 'run_cycle' ? 'run_cycle' : 'ingest_url') as JobType,
      payload: (typeof j.payload === 'object' && j.payload ? j.payload : {}) as Record<
        string,
        unknown
      >,
      status: (['pending', 'running', 'done', 'failed'].includes(String(j.status))
        ? j.status
        : 'pending') as JobStatus,
      result: j.result ?? null,
      error: typeof j.error === 'string' ? j.error : null,
      created_at: toIsoString(j.created_at) || new Date().toISOString(),
      finished_at: toIsoString(j.finished_at),
    }));

    return NextResponse.json({ dbConfigured: true, jobs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load jobs' },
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

  let body: {
    type?: unknown;
    url?: unknown;
    niche?: unknown;
    note?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const jobType = body.type === 'run_cycle' ? 'run_cycle' : 'ingest_url';
  const niche = typeof body.niche === 'string' && body.niche.trim() ? body.niche.trim() : null;
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

  let payload: Record<string, unknown> = {};
  if (jobType === 'ingest_url') {
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const videoId = extractYouTubeVideoId(rawUrl);
    if (!videoId) {
      return NextResponse.json(
        { error: 'Enter a valid YouTube video URL or 11-character video ID.' },
        { status: 400 }
      );
    }
    payload = {
      url: `https://www.youtube.com/watch?v=${videoId}`,
      video_id: videoId,
      niche,
      note: note || null,
    };
  } else {
    payload = {
      niche,
    };
  }

  try {
    const db = await getDb();
    const now = new Date();
    const doc = {
      type: jobType,
      payload,
      status: 'pending' as const,
      result: null,
      error: null,
      created_at: now,
      finished_at: null,
    };

    const inserted = await db.collection('jobs').insertOne(doc);
    return NextResponse.json(
      {
        ok: true,
        job: {
          ...doc,
          _id: String(inserted.insertedId),
          created_at: now.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to queue job' },
      { status: 500 }
    );
  }
}
