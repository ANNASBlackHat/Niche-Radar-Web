import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerAuth } from '@/lib/auth';
import { getDb, isMongoConfigured } from '@/lib/mongodb';
import { toIsoString } from '@/lib/format';
import type { SettingsDoc } from '@/lib/types';

const DEFAULT_SETTINGS: SettingsDoc = {
  key: 'owner_settings',
  ai_features: {
    topic_extraction: true,
    niche_matching: true,
    threshold_proposals: true,
    keyword_expansion: false,
  },
  auto_apply_thresholds: false,
  alert_rules: {
    instant_min_views_per_hour: 500,
    instant_min_ratio: 2.0,
    digest_min_views_per_hour: 150,
    include_favorite_channels_in_instant: true,
  },
  digest_time_wib: '07:30',
  timezone: 'Asia/Jakarta',
  provider_order: ['youtube_api', 'rss', 'monid'],
  updated_at: new Date().toISOString(),
};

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
    const doc = await db.collection('settings').findOne({ key: 'owner_settings' });
    if (!doc) {
      return NextResponse.json({ dbConfigured: true, settings: DEFAULT_SETTINGS });
    }

    const settings: SettingsDoc = {
      _id: String(doc._id),
      key: 'owner_settings',
      ai_features: {
        topic_extraction: doc.ai_features?.topic_extraction ?? true,
        niche_matching: doc.ai_features?.niche_matching ?? true,
        threshold_proposals: doc.ai_features?.threshold_proposals ?? true,
        keyword_expansion: doc.ai_features?.keyword_expansion ?? false,
      },
      auto_apply_thresholds: Boolean(doc.auto_apply_thresholds ?? false),
      alert_rules: {
        instant_min_views_per_hour:
          typeof doc.alert_rules?.instant_min_views_per_hour === 'number'
            ? doc.alert_rules.instant_min_views_per_hour
            : 500,
        instant_min_ratio:
          typeof doc.alert_rules?.instant_min_ratio === 'number'
            ? doc.alert_rules.instant_min_ratio
            : 2.0,
        digest_min_views_per_hour:
          typeof doc.alert_rules?.digest_min_views_per_hour === 'number'
            ? doc.alert_rules.digest_min_views_per_hour
            : 150,
        include_favorite_channels_in_instant:
          doc.alert_rules?.include_favorite_channels_in_instant ?? true,
      },
      digest_time_wib:
        typeof doc.digest_time_wib === 'string' ? doc.digest_time_wib : '07:30',
      timezone: typeof doc.timezone === 'string' ? doc.timezone : 'Asia/Jakarta',
      provider_order: Array.isArray(doc.provider_order)
        ? doc.provider_order.filter((x): x is string => typeof x === 'string')
        : ['youtube_api', 'rss', 'monid'],
      updated_at: toIsoString(doc.updated_at) || new Date().toISOString(),
    };

    return NextResponse.json({ dbConfigured: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load settings' },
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

  let body: Partial<SettingsDoc>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const existing = await db.collection('settings').findOne({ key: 'owner_settings' });
    const now = new Date();

    const nextSettings = {
      key: 'owner_settings' as const,
      ai_features: {
        topic_extraction:
          body.ai_features?.topic_extraction ??
          existing?.ai_features?.topic_extraction ??
          true,
        niche_matching:
          body.ai_features?.niche_matching ?? existing?.ai_features?.niche_matching ?? true,
        threshold_proposals:
          body.ai_features?.threshold_proposals ??
          existing?.ai_features?.threshold_proposals ??
          true,
        keyword_expansion:
          body.ai_features?.keyword_expansion ??
          existing?.ai_features?.keyword_expansion ??
          false,
      },
      auto_apply_thresholds:
        typeof body.auto_apply_thresholds === 'boolean'
          ? body.auto_apply_thresholds
          : Boolean(existing?.auto_apply_thresholds ?? false),
      alert_rules: {
        instant_min_views_per_hour:
          typeof body.alert_rules?.instant_min_views_per_hour === 'number'
            ? Math.max(0, body.alert_rules.instant_min_views_per_hour)
            : existing?.alert_rules?.instant_min_views_per_hour ?? 500,
        instant_min_ratio:
          typeof body.alert_rules?.instant_min_ratio === 'number'
            ? Math.max(0, body.alert_rules.instant_min_ratio)
            : existing?.alert_rules?.instant_min_ratio ?? 2.0,
        digest_min_views_per_hour:
          typeof body.alert_rules?.digest_min_views_per_hour === 'number'
            ? Math.max(0, body.alert_rules.digest_min_views_per_hour)
            : existing?.alert_rules?.digest_min_views_per_hour ?? 150,
        include_favorite_channels_in_instant:
          typeof body.alert_rules?.include_favorite_channels_in_instant === 'boolean'
            ? body.alert_rules.include_favorite_channels_in_instant
            : existing?.alert_rules?.include_favorite_channels_in_instant ?? true,
      },
      digest_time_wib:
        typeof body.digest_time_wib === 'string' && /^\d{2}:\d{2}$/.test(body.digest_time_wib)
          ? body.digest_time_wib
          : existing?.digest_time_wib ?? '07:30',
      timezone: 'Asia/Jakarta',
      provider_order: Array.isArray(body.provider_order)
        ? body.provider_order.filter((x): x is string =>
            ['youtube_api', 'rss', 'monid'].includes(String(x))
          )
        : existing?.provider_order ?? ['youtube_api', 'rss', 'monid'],
      updated_at: now,
    };

    await db
      .collection('settings')
      .updateOne({ key: 'owner_settings' }, { $set: nextSettings }, { upsert: true });

    if (
      Array.isArray(body.provider_order) &&
      JSON.stringify(body.provider_order) !== JSON.stringify(existing?.provider_order)
    ) {
      await db.collection('niches').updateMany(
        {},
        { $set: { provider_order: nextSettings.provider_order, updated_at: now } }
      );
    }

    return NextResponse.json({
      ok: true,
      settings: { ...nextSettings, updated_at: now.toISOString() },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save settings' },
      { status: 500 }
    );
  }
}
