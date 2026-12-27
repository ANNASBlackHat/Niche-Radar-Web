import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { isSafeExternalUrl } from '@/lib/format';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid idea ID' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (
    body.stage !== undefined &&
    ['saved', 'researching', 'scripting', 'published'].includes(String(body.stage))
  ) {
    updates.stage = body.stage;
  }
  if (typeof body.title_snapshot === 'string') {
    updates.title_snapshot = body.title_snapshot.trim() || null;
  }
  if (typeof body.hook === 'string') {
    updates.hook = body.hook.trim();
  }
  if (typeof body.angle === 'string') {
    updates.angle = body.angle.trim();
  }
  if (typeof body.notes === 'string') {
    updates.notes = body.notes.trim();
  }
  if (typeof body.link === 'string') {
    const trimmed = body.link.trim();
    if (trimmed && !isSafeExternalUrl(trimmed)) {
      return NextResponse.json({ error: 'Invalid link URL' }, { status: 400 });
    }
    updates.link = trimmed;
  }
  if (typeof body.owner_video_url === 'string') {
    const trimmed = body.owner_video_url.trim();
    if (trimmed && !isSafeExternalUrl(trimmed)) {
      return NextResponse.json({ error: 'Invalid published video URL' }, { status: 400 });
    }
    updates.owner_video_url = trimmed;
  }
  if (Array.isArray(body.fact_check_sources)) {
    updates.fact_check_sources = body.fact_check_sources
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.trim())
      .filter(Boolean);
  }

  try {
    const db = await getDb();
    const res = await db
      .collection('ideas')
      .updateOne({ _id: new ObjectId(id) }, { $set: updates });
    if (res.matchedCount === 0) {
      return NextResponse.json({ error: 'Idea not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update idea' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid idea ID' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const res = await db.collection('ideas').deleteOne({ _id: new ObjectId(id) });
    if (res.deletedCount === 0) {
      return NextResponse.json({ error: 'Idea not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete idea' },
      { status: 500 }
    );
  }
}
