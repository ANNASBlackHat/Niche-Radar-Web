import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { ConfigChangelogDoc } from '@/lib/types';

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
    const [changelogRaw, feedbackRaw, videosRaw, keywordsRaw, quotaRaw] = await Promise.all([
      db.collection('config_changelog').find({}).sort({ changed_at: -1, version: -1 }).limit(100).toArray(),
      db.collection('feedback').find({ action: { $in: ['like', 'dislike', 'made'] } }).toArray(),
      db
        .collection('videos')
        .find({}, { projection: { status: 1, owner_vote: 1, score_details: 1, published_at: 1, first_seen_at: 1 } })
        .limit(500)
        .toArray(),
      db.collection('keywords').find({}).toArray(),
      db.collection('quota_ledger').find({ provider: 'youtube_search' }).toArray(),
    ]);

    let likeCount = 0;
    let madeCount = 0;
    let dislikeCount = 0;
    for (const f of feedbackRaw) {
      if (f.action === 'like') likeCount++;
      else if (f.action === 'made') madeCount++;
      else if (f.action === 'dislike') dislikeCount++;
    }
    const totalVotes = likeCount + madeCount + dislikeCount;
    const usefulTotal = likeCount + madeCount;
    const usefulRate = totalVotes > 0 ? Math.round((usefulTotal / totalVotes) * 100) : null;

    const totalSearches = quotaRaw.reduce(
      (sum, q) => sum + (typeof q.used === 'number' ? q.used : 0),
      0
    );
    const usefulPer100Searches =
      totalSearches > 0 ? Number(((usefulTotal / totalSearches) * 100).toFixed(1)) : null;

    const alertAges: number[] = [];
    for (const v of videosRaw) {
      if (v.status === 'alerted') {
        const ageFromScore =
          v.score_details && typeof v.score_details.age_hours === 'number'
            ? v.score_details.age_hours
            : null;
        if (ageFromScore !== null) {
          alertAges.push(ageFromScore);
        } else if (v.published_at && v.first_seen_at) {
          const diff =
            (new Date(String(v.first_seen_at)).getTime() -
              new Date(String(v.published_at)).getTime()) /
            3_600_000;
          if (Number.isFinite(diff) && diff >= 0) alertAges.push(diff);
        }
      }
    }
    alertAges.sort((a, b) => a - b);
    const medianAlertAgeHours =
      alertAges.length > 0
        ? Number(alertAges[Math.floor(alertAges.length / 2)].toFixed(1))
        : null;

    const originBuckets: Record<
      string,
      { origin: string; count: number; active: number; totalWins: number; totalLosses: number }
    > = {
      seed: { origin: 'seed', count: 0, active: 0, totalWins: 0, totalLosses: 0 },
      algorithm: { origin: 'algorithm', count: 0, active: 0, totalWins: 0, totalLosses: 0 },
      llm: { origin: 'llm', count: 0, active: 0, totalWins: 0, totalLosses: 0 },
    };

    for (const k of keywordsRaw) {
      const origin =
        k.origin === 'seed' || k.origin === 'algorithm' || k.origin === 'llm'
          ? k.origin
          : 'algorithm';
      const bucket = originBuckets[origin];
      bucket.count++;
      if (k.active !== false) bucket.active++;
      bucket.totalWins += typeof k.wins === 'number' ? k.wins : 1;
      bucket.totalLosses += typeof k.losses === 'number' ? k.losses : 1;
    }

    const keywordOriginStats = Object.values(originBuckets).map((b) => {
      const denom = b.totalWins + b.totalLosses;
      return {
        origin: b.origin,
        count: b.count,
        active: b.active,
        winRate: denom > 0 ? Math.round((b.totalWins / denom) * 100) : 0,
      };
    });

    const changelog: ConfigChangelogDoc[] = changelogRaw.map((c) => ({
      _id: String(c._id),
      key: String(c.key),
      old_value: c.old_value ?? null,
      new_value: c.new_value ?? null,
      changed_by: typeof c.changed_by === 'string' ? c.changed_by : 'algorithm',
      reason: typeof c.reason === 'string' ? c.reason : null,
      niche: typeof c.niche === 'string' ? c.niche : null,
      version: typeof c.version === 'number' ? c.version : 1,
      changed_at: toIsoString(c.changed_at) || new Date().toISOString(),
      proposal_status:
        c.proposal_status === 'pending' ||
        c.proposal_status === 'approved' ||
        c.proposal_status === 'rejected' ||
        c.proposal_status === 'rolled_back'
          ? c.proposal_status
          : null,
      rolled_back_at: toIsoString(c.rolled_back_at),
    }));

    return NextResponse.json({
      dbConfigured: true,
      metrics: {
        usefulRate,
        usefulTotal,
        totalVotes,
        usefulPer100Searches,
        totalSearches,
        medianAlertAgeHours,
        keywordOriginStats,
      },
      changelog,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load learning data' },
      { status: 500 }
    );
  }
}

async function applyConfigValue(
  db: Awaited<ReturnType<typeof getDb>>,
  niche: string | null,
  key: string,
  value: unknown
) {
  if (niche) {
    await db
      .collection('niches')
      .updateOne({ key: niche }, { $set: { [key]: value, updated_at: new Date() } });
  } else {
    await db
      .collection('settings')
      .updateOne(
        { key: 'owner_settings' },
        { $set: { [key]: value, updated_at: new Date() } },
        { upsert: true }
      );
  }
}

export async function POST(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: { id?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id : '';
  const action = body.action;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid changelog ID' }, { status: 400 });
  }
  if (action !== 'approve' && action !== 'reject' && action !== 'rollback') {
    return NextResponse.json({ error: 'Invalid learning action' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const entry = await db.collection('config_changelog').findOne({ _id: new ObjectId(id) });
    if (!entry) {
      return NextResponse.json({ error: 'Changelog entry not found' }, { status: 404 });
    }

    const now = new Date();
    const niche = typeof entry.niche === 'string' ? entry.niche : null;
    const configKey = typeof entry.key === 'string' ? entry.key : '';

    if (action === 'approve') {
      if (configKey) {
        await applyConfigValue(db, niche, configKey, entry.new_value);
      }
      await db.collection('config_changelog').updateOne(
        { _id: new ObjectId(id) },
        { $set: { proposal_status: 'approved', approved_at: now } }
      );
      return NextResponse.json({ ok: true, status: 'approved' });
    }

    if (action === 'reject') {
      await db.collection('config_changelog').updateOne(
        { _id: new ObjectId(id) },
        { $set: { proposal_status: 'rejected', rejected_at: now } }
      );
      return NextResponse.json({ ok: true, status: 'rejected' });
    }

    // Rollback
    if (configKey) {
      await applyConfigValue(db, niche, configKey, entry.old_value);
    }

    const lastLog = await db
      .collection('config_changelog')
      .find({})
      .sort({ version: -1 })
      .limit(1)
      .toArray();
    const nextVersion = typeof lastLog[0]?.version === 'number' ? lastLog[0].version + 1 : 1;

    await db.collection('config_changelog').updateOne(
      { _id: new ObjectId(id) },
      { $set: { proposal_status: 'rolled_back', rolled_back_at: now } }
    );

    await db.collection('config_changelog').insertOne({
      key: configKey,
      old_value: entry.new_value,
      new_value: entry.old_value,
      changed_by: 'owner',
      reason: `Rollback of v${entry.version ?? '?'}`,
      niche,
      version: nextVersion,
      changed_at: now,
      proposal_status: 'approved',
    });

    return NextResponse.json({ ok: true, status: 'rolled_back' });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to process action' },
      { status: 500 }
    );
  }
}
