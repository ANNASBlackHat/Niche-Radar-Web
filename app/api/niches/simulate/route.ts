import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import type { NicheThresholds } from '@/lib/types';

function evaluateVideoAgainstThresholds(
  v: Record<string, unknown>,
  t: Partial<NicheThresholds>
): { passes: boolean; failedRules: string[] } {
  const failedRules: string[] = [];
  const scoreDetails =
    typeof v.score_details === 'object' && v.score_details
      ? (v.score_details as Record<string, unknown>)
      : {};

  const views = typeof v.view_count === 'number' ? v.view_count : null;
  const vph = typeof scoreDetails.views_per_hour === 'number' ? scoreDetails.views_per_hour : null;
  const ratio =
    typeof scoreDetails.views_to_subs_ratio === 'number'
      ? scoreDetails.views_to_subs_ratio
      : null;
  const duration = typeof v.duration_seconds === 'number' ? v.duration_seconds : null;

  let ageHours: number | null =
    typeof scoreDetails.age_hours === 'number' ? scoreDetails.age_hours : null;
  if (ageHours === null && v.published_at) {
    const pubMs = new Date(String(v.published_at)).getTime();
    if (!Number.isNaN(pubMs)) {
      ageHours = Math.max(0, (Date.now() - pubMs) / 3_600_000);
    }
  }

  if (typeof t.min_views === 'number' && t.min_views > 0) {
    if (views === null || views < t.min_views) failedRules.push('min_views');
  }
  if (typeof t.min_views_per_hour === 'number' && t.min_views_per_hour > 0) {
    if (vph === null || vph < t.min_views_per_hour) failedRules.push('min_views_per_hour');
  }
  if (typeof t.max_age_hours === 'number' && t.max_age_hours > 0) {
    if (ageHours !== null && ageHours > t.max_age_hours) failedRules.push('max_age_hours');
  }
  if (typeof t.min_views_to_subs_ratio === 'number' && t.min_views_to_subs_ratio > 0) {
    if (ratio !== null && ratio < t.min_views_to_subs_ratio) {
      failedRules.push('min_views_to_subs_ratio');
    }
  }
  if (typeof t.min_duration_seconds === 'number' && t.min_duration_seconds > 0) {
    if (duration !== null && duration < t.min_duration_seconds) {
      failedRules.push('min_duration_seconds');
    }
  }
  if (typeof t.max_duration_seconds === 'number' && t.max_duration_seconds > 0) {
    if (duration !== null && duration > t.max_duration_seconds) {
      failedRules.push('max_duration_seconds');
    }
  }

  return { passes: failedRules.length === 0, failedRules };
}

export async function POST(req: NextRequest) {
  const authErr = requireOwnerAuth(req);
  if (authErr) return authErr;

  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: {
    nicheKey?: unknown;
    candidateThresholds?: Partial<NicheThresholds>;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const nicheKey = typeof body.nicheKey === 'string' ? body.nicheKey.trim() : '';
  const candidate = body.candidateThresholds ?? {};

  try {
    const db = await getDb();
    const nicheDoc = nicheKey ? await db.collection('niches').findOne({ key: nicheKey }) : null;
    const baseline =
      nicheDoc && typeof nicheDoc.filters === 'object' && nicheDoc.filters
        ? (nicheDoc.filters as Partial<NicheThresholds>)
        : {};

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 3600_000);
    const query: Record<string, unknown> = {
      first_seen_at: { $gte: thirtyDaysAgo },
    };
    if (nicheKey) {
      query.niche = nicheKey;
    }

    const videos = await db
      .collection('videos')
      .find(query)
      .sort({ published_at: -1, first_seen_at: -1 })
      .limit(200)
      .toArray();

    let baselineAlerts = 0;
    let simulatedAlerts = 0;
    let newlyIncluded = 0;
    let newlyFiltered = 0;

    const sampleChanges: Array<{
      video_id: string;
      title: string;
      change: 'added' | 'removed';
      failedRules: string[];
    }> = [];

    for (const v of videos) {
      const baseEval = evaluateVideoAgainstThresholds(v, baseline);
      const simEval = evaluateVideoAgainstThresholds(v, candidate);
      if (baseEval.passes) baselineAlerts++;
      if (simEval.passes) simulatedAlerts++;

      if (!baseEval.passes && simEval.passes) {
        newlyIncluded++;
        if (sampleChanges.length < 10) {
          sampleChanges.push({
            video_id: String(v.video_id),
            title: typeof v.title === 'string' ? v.title : '(untitled)',
            change: 'added',
            failedRules: [],
          });
        }
      } else if (baseEval.passes && !simEval.passes) {
        newlyFiltered++;
        if (sampleChanges.length < 10) {
          sampleChanges.push({
            video_id: String(v.video_id),
            title: typeof v.title === 'string' ? v.title : '(untitled)',
            change: 'removed',
            failedRules: simEval.failedRules,
          });
        }
      }
    }

    return NextResponse.json({
      evaluatedCount: videos.length,
      baselineAlerts,
      simulatedAlerts,
      newlyIncluded,
      newlyFiltered,
      sampleChanges,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Simulation failed' },
      { status: 500 }
    );
  }
}
