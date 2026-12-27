import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { KeywordDoc, NicheDoc } from '@/lib/types';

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
    const [rawNiches, rawKeywords] = await Promise.all([
      db.collection('niches').find({}).sort({ key: 1 }).toArray(),
      db.collection('keywords').find({}).sort({ wins: -1, term: 1 }).toArray(),
    ]);

    const niches: NicheDoc[] = rawNiches.map((n) => ({
      _id: String(n._id),
      key: String(n.key),
      name: typeof n.name === 'string' ? n.name : String(n.key),
      sentence: typeof n.sentence === 'string' ? n.sentence : '',
      language: typeof n.language === 'string' ? n.language : 'en',
      format: typeof n.format === 'string' ? n.format : 'long',
      seed_keywords: Array.isArray(n.seed_keywords)
        ? n.seed_keywords.filter((x): x is string => typeof x === 'string')
        : [],
      templates: Array.isArray(n.templates)
        ? n.templates.filter((x): x is string => typeof x === 'string')
        : [],
      blocklist_terms: Array.isArray(n.blocklist_terms)
        ? n.blocklist_terms.filter((x): x is string => typeof x === 'string')
        : [],
      discovery:
        typeof n.discovery === 'object' && n.discovery ? (n.discovery as Record<string, unknown>) : {},
      filters:
        typeof n.filters === 'object' && n.filters ? (n.filters as Record<string, unknown>) : {},
      exploration_share:
        typeof n.exploration_share === 'number' ? n.exploration_share : 0.1,
      timezone: typeof n.timezone === 'string' ? n.timezone : 'Asia/Jakarta',
      provider_order: Array.isArray(n.provider_order)
        ? n.provider_order.filter((x): x is string => typeof x === 'string')
        : ['youtube_api', 'rss', 'monid'],
      updated_at: toIsoString(n.updated_at) || new Date().toISOString(),
    }));

    const keywords: KeywordDoc[] = rawKeywords.map((k) => ({
      _id: String(k._id),
      niche: String(k.niche),
      term: String(k.term),
      origin:
        k.origin === 'seed' || k.origin === 'algorithm' || k.origin === 'llm'
          ? k.origin
          : 'algorithm',
      wins: typeof k.wins === 'number' ? k.wins : 1,
      losses: typeof k.losses === 'number' ? k.losses : 1,
      hop: typeof k.hop === 'number' ? k.hop : 0,
      active: typeof k.active === 'boolean' ? k.active : true,
      paused_at: toIsoString(k.paused_at),
    }));

    return NextResponse.json({ dbConfigured: true, niches, keywords });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load niches' },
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

  const rawKey = typeof body.key === 'string' ? body.key.trim().toLowerCase() : '';
  const key = rawKey.replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const sentence = typeof body.sentence === 'string' ? body.sentence.trim() : '';

  if (!key || !name) {
    return NextResponse.json({ error: 'Niche key and name are required.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const existing = await db.collection('niches').findOne({ key });
    if (existing) {
      return NextResponse.json({ error: 'A niche with this key already exists.' }, { status: 409 });
    }

    const now = new Date();
    const seedKeywords = Array.isArray(body.seed_keywords)
      ? body.seed_keywords
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim())
          .filter(Boolean)
      : [];

    const doc = {
      key,
      name,
      sentence,
      language: typeof body.language === 'string' ? body.language.trim() || 'en' : 'en',
      format: typeof body.format === 'string' ? body.format.trim() || 'long' : 'long',
      seed_keywords: seedKeywords,
      templates: [],
      blocklist_terms: [],
      discovery: {},
      filters: {
        min_views: 5000,
        min_views_per_hour: 150,
        max_age_hours: 168,
        min_views_to_subs_ratio: 0.5,
        min_duration_seconds: 180,
        max_duration_seconds: 3600,
      },
      exploration_share: 0.1,
      timezone: 'Asia/Jakarta',
      provider_order: ['youtube_api', 'rss', 'monid'],
      updated_at: now,
    };

    const res = await db.collection('niches').insertOne(doc);

    if (seedKeywords.length > 0) {
      await db.collection('keywords').insertMany(
        seedKeywords.map((term) => ({
          niche: key,
          term,
          origin: 'seed',
          wins: 1,
          losses: 1,
          hop: 0,
          active: true,
          paused_at: null,
        })),
        { ordered: false }
      ).catch(() => {});
    }

    return NextResponse.json(
      { ok: true, niche: { ...doc, _id: String(res.insertedId), updated_at: now.toISOString() } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create niche' },
      { status: 500 }
    );
  }
}
