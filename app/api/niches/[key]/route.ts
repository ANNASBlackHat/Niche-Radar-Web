import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ key: string }> }
) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { key } = await context.params;
  if (!key || !/^[a-zA-Z0-9_-]+$/.test(key)) {
    return NextResponse.json({ error: 'Invalid niche key' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const existing = await db.collection('niches').findOne({ key });
    if (!existing) {
      return NextResponse.json({ error: 'Niche not found' }, { status: 404 });
    }

    const now = new Date();
    const updates: Record<string, unknown> = { updated_at: now };
    const changelogItems: Array<{ key: string; old_value: unknown; new_value: unknown }> = [];

    if (typeof body.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim();
    }
    if (typeof body.sentence === 'string' && body.sentence !== existing.sentence) {
      updates.sentence = body.sentence.trim();
      changelogItems.push({
        key: 'sentence',
        old_value: existing.sentence ?? '',
        new_value: updates.sentence,
      });
    }
    if (typeof body.language === 'string' && body.language.trim()) {
      updates.language = body.language.trim();
    }
    if (typeof body.format === 'string' && body.format.trim()) {
      updates.format = body.format.trim();
    }
    if (Array.isArray(body.blocklist_terms)) {
      const cleaned = body.blocklist_terms
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim())
        .filter(Boolean);
      updates.blocklist_terms = cleaned;
    }
    if (typeof body.exploration_share === 'number' && Number.isFinite(body.exploration_share)) {
      const nextShare = Number(clamp(body.exploration_share, 0, 0.4).toFixed(2));
      if (nextShare !== existing.exploration_share) {
        updates.exploration_share = nextShare;
        changelogItems.push({
          key: 'exploration_share',
          old_value: existing.exploration_share ?? 0.1,
          new_value: nextShare,
        });
      }
    }

    if (body.filters && typeof body.filters === 'object' && !Array.isArray(body.filters)) {
      const f = body.filters as Record<string, unknown>;
      const prevFilters =
        typeof existing.filters === 'object' && existing.filters
          ? (existing.filters as Record<string, unknown>)
          : {};
      const nextFilters: Record<string, unknown> = { ...prevFilters };

      const bounds: Record<string, [number, number]> = {
        min_views: [0, 5_000_000],
        min_views_per_hour: [0, 100_000],
        max_age_hours: [1, 720],
        min_views_to_subs_ratio: [0, 50],
        min_duration_seconds: [0, 7200],
        max_duration_seconds: [30, 36000],
      };

      for (const [field, [minVal, maxVal]] of Object.entries(bounds)) {
        if (typeof f[field] === 'number' && Number.isFinite(f[field] as number)) {
          const clamped = clamp(f[field] as number, minVal, maxVal);
          if (clamped !== prevFilters[field]) {
            changelogItems.push({
              key: `filters.${field}`,
              old_value: prevFilters[field] ?? null,
              new_value: clamped,
            });
          }
          nextFilters[field] = clamped;
        }
      }
      updates.filters = nextFilters;
    }

    await db.collection('niches').updateOne({ key }, { $set: updates });

    if (changelogItems.length > 0) {
      const lastLog = await db
        .collection('config_changelog')
        .find({})
        .sort({ version: -1 })
        .limit(1)
        .toArray();
      let nextVersion = typeof lastLog[0]?.version === 'number' ? lastLog[0].version + 1 : 1;

      const reason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim()
          : 'Updated from web console';

      await db.collection('config_changelog').insertMany(
        changelogItems.map((item) => ({
          key: item.key,
          old_value: item.old_value,
          new_value: item.new_value,
          changed_by: 'owner',
          reason,
          niche: key,
          version: nextVersion++,
          changed_at: now,
          proposal_status: 'approved',
        }))
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update niche' },
      { status: 500 }
    );
  }
}
