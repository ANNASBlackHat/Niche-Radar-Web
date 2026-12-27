import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { JobDoc, QuotaLedgerDoc, RunLogDoc } from '@/lib/types';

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
    const now = new Date();
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 3600_000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600_000);

    const [quotasRaw, runLogsRaw, jobsRaw, nichesRaw, recentVideosAgg, expiringVideosCount, expiringChannelsCount] =
      await Promise.all([
        db.collection('quota_ledger').find({}).sort({ window_start: -1 }).limit(20).toArray(),
        db.collection('run_logs').find({}).sort({ started_at: -1 }).limit(30).toArray(),
        db.collection('jobs').find({}).sort({ created_at: -1 }).limit(20).toArray(),
        db.collection('niches').find({}, { projection: { key: 1, name: 1 } }).toArray(),
        db
          .collection('videos')
          .aggregate([
            { $match: { first_seen_at: { $gte: sevenDaysAgo } } },
            { $group: { _id: '$niche', count: { $sum: 1 } } },
          ])
          .toArray(),
        db.collection('videos').countDocuments({
          api_stats_expires_at: { $lte: sevenDaysFromNow, $ne: null },
        }),
        db.collection('channels').countDocuments({
          api_stats_expires_at: { $lte: sevenDaysFromNow, $ne: null },
        }),
      ]);

    const recentCountByNiche = new Map<string, number>();
    for (const row of recentVideosAgg) {
      if (typeof row._id === 'string') {
        recentCountByNiche.set(row._id, typeof row.count === 'number' ? row.count : 0);
      }
    }

    const quietNiches = nichesRaw
      .map((n) => ({
        key: String(n.key),
        name: typeof n.name === 'string' ? n.name : String(n.key),
        recentVideos7d: recentCountByNiche.get(String(n.key)) ?? 0,
      }))
      .filter((n) => n.recentVideos7d === 0);

    const quotas: QuotaLedgerDoc[] = quotasRaw.map((q) => ({
      _id: String(q._id),
      provider: String(q.provider),
      window: String(q.window),
      window_start: toIsoString(q.window_start) || now.toISOString(),
      used: typeof q.used === 'number' ? q.used : 0,
      limit: typeof q.limit === 'number' ? q.limit : 100,
    }));

    const runLogs: RunLogDoc[] = runLogsRaw.map((r) => ({
      _id: String(r._id),
      mode: typeof r.mode === 'string' ? r.mode : 'cycle',
      niche: typeof r.niche === 'string' ? r.niche : null,
      started_at: toIsoString(r.started_at) || now.toISOString(),
      finished_at: toIsoString(r.finished_at),
      status: r.status === 'error' ? 'error' : 'ok',
      summary:
        typeof r.summary === 'object' && r.summary
          ? (r.summary as Record<string, unknown>)
          : null,
      error: typeof r.error === 'string' ? r.error : null,
    }));

    const jobs: JobDoc[] = jobsRaw.map((j) => ({
      _id: String(j._id),
      type: j.type === 'run_cycle' ? 'run_cycle' : 'ingest_url',
      payload:
        typeof j.payload === 'object' && j.payload ? (j.payload as Record<string, unknown>) : {},
      status: (['pending', 'running', 'done', 'failed'].includes(String(j.status))
        ? j.status
        : 'pending') as JobDoc['status'],
      result: j.result ?? null,
      error: typeof j.error === 'string' ? j.error : null,
      created_at: toIsoString(j.created_at) || now.toISOString(),
      finished_at: toIsoString(j.finished_at),
    }));

    const lastSuccessfulRun = runLogs.find((r) => r.status === 'ok') ?? null;

    return NextResponse.json({
      dbConfigured: true,
      quotas,
      runLogs,
      lastSuccessfulRun,
      jobs,
      quietNiches,
      expiringData: {
        videosExpiringSoon: expiringVideosCount,
        channelsExpiringSoon: expiringChannelsCount,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load health telemetry' },
      { status: 500 }
    );
  }
}
