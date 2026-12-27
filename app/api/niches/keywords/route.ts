import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';

export async function POST(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: { niche?: unknown; term?: unknown; origin?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const niche = typeof body.niche === 'string' ? body.niche.trim() : '';
  const term = typeof body.term === 'string' ? body.term.trim() : '';
  const origin =
    body.origin === 'seed' || body.origin === 'algorithm' || body.origin === 'llm'
      ? body.origin
      : 'seed';

  if (!niche || !term) {
    return NextResponse.json({ error: 'Niche and keyword term are required.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const existing = await db.collection('keywords').findOne({ niche, term });
    if (existing) {
      return NextResponse.json({ error: 'Keyword already exists in this niche.' }, { status: 409 });
    }

    const doc = {
      niche,
      term,
      origin,
      wins: 1,
      losses: 1,
      hop: origin === 'seed' ? 0 : 1,
      active: true,
      paused_at: null,
    };

    const res = await db.collection('keywords').insertOne(doc);
    if (origin === 'seed') {
      await db
        .collection('niches')
        .updateOne({ key: niche }, { $addToSet: { seed_keywords: term } });
    }

    return NextResponse.json(
      { ok: true, keyword: { ...doc, _id: String(res.insertedId) } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to add keyword' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: { niche?: unknown; term?: unknown; active?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const niche = typeof body.niche === 'string' ? body.niche.trim() : '';
  const term = typeof body.term === 'string' ? body.term.trim() : '';
  const active = Boolean(body.active);

  if (!niche || !term) {
    return NextResponse.json({ error: 'Niche and keyword term are required.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const res = await db.collection('keywords').updateOne(
      { niche, term },
      {
        $set: {
          active,
          paused_at: active ? null : new Date(),
        },
      }
    );

    if (res.matchedCount === 0) {
      return NextResponse.json({ error: 'Keyword not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, active });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update keyword' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { searchParams } = new URL(req.url);
  const niche = searchParams.get('niche')?.trim() || '';
  const term = searchParams.get('term')?.trim() || '';

  if (!niche || !term) {
    return NextResponse.json({ error: 'Niche and term are required.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const keyword = await db.collection('keywords').findOne({ niche, term });
    if (!keyword) {
      return NextResponse.json({ error: 'Keyword not found' }, { status: 404 });
    }
    if (keyword.origin === 'seed') {
      return NextResponse.json(
        { error: 'Seed keywords cannot be deleted; pause them instead.' },
        { status: 400 }
      );
    }

    await db.collection('keywords').deleteOne({ niche, term });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete keyword' },
      { status: 500 }
    );
  }
}
