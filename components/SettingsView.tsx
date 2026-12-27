'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import type { SettingsDoc } from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';

interface SettingsViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

export default function SettingsView({ authStatus, onRefreshAuth }: SettingsViewProps) {
  const [settings, setSettings] = useState<SettingsDoc | null>(null);
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    apiFetch<{ settings: SettingsDoc }>('/api/settings')
      .then((res) => {
        if (!active) return;
        setSettings(res.settings);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load settings.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured]);

  const moveProvider = (index: number, direction: -1 | 1) => {
    if (!settings) return;
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= settings.provider_order.length) return;
    const copy = [...settings.provider_order];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    setSettings({ ...settings, provider_order: copy });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{ settings: SettingsDoc }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      setSavedMessage('Settings saved to MongoDB.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Settings"
      description="Control AI features, threshold automation, Telegram alert vs digest rules (WIB), and provider fallback order."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
    >
      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 h-64 animate-pulse" />
      ) : error && !settings ? (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-6 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : settings ? (
        <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
          {/* AI Toggles */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                AI features
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Enable or disable LLM assistance per pipeline step. When off, the engine falls back to trusted channels and deterministic rules.
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  [
                    'topic_extraction',
                    'Topic extraction',
                    'Group discovered uploads into readable topic clusters.',
                  ],
                  [
                    'niche_matching',
                    'Niche sentence matching',
                    'Accept channel uploads that fit your niche sentence without keyword hits.',
                  ],
                  [
                    'threshold_proposals',
                    'Threshold calibration proposals',
                    'Generate suggested threshold adjustments in Learning.',
                  ],
                  [
                    'keyword_expansion',
                    'LLM keyword expansion',
                    'Propose new long-tail search terms beyond algorithmic n-grams.',
                  ],
                ] as const
              ).map(([field, title, desc]) => (
                <label
                  key={field}
                  className="py-3 flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.ai_features[field]}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        ai_features: {
                          ...settings.ai_features,
                          [field]: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-slate-900 dark:accent-slate-100 rounded"
                  />
                </label>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Auto-apply threshold proposals
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Default off. When disabled, AI proposals wait for manual approval in Learning.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.auto_apply_thresholds}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      auto_apply_thresholds: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-slate-900 dark:accent-slate-100 rounded"
                />
              </label>
            </div>
          </section>

          {/* Alert vs Digest Rules */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Alert vs digest rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                High-velocity breakouts trigger instant Telegram alerts; everything else batches into the daily WIB digest.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 tabular-nums">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Instant alert min views / hour
                </label>
                <input
                  type="number"
                  min={0}
                  value={settings.alert_rules.instant_min_views_per_hour}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      alert_rules: {
                        ...settings.alert_rules,
                        instant_min_views_per_hour: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Instant alert min views / subs ratio
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={settings.alert_rules.instant_min_ratio}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      alert_rules: {
                        ...settings.alert_rules,
                        instant_min_ratio: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Digest min views / hour
                </label>
                <input
                  type="number"
                  min={0}
                  value={settings.alert_rules.digest_min_views_per_hour}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      alert_rules: {
                        ...settings.alert_rules,
                        digest_min_views_per_hour: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Daily digest time (WIB / Asia/Jakarta)
                </label>
                <input
                  type="time"
                  value={settings.digest_time_wib}
                  onChange={(e) =>
                    setSettings({ ...settings, digest_time_wib: e.target.value })
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <label className="pt-2 flex items-center justify-between gap-4 cursor-pointer">
              <span className="text-sm text-slate-800 dark:text-slate-200">
                Send instant alerts for favorite channels regardless of velocity
              </span>
              <input
                type="checkbox"
                checked={settings.alert_rules.include_favorite_channels_in_instant}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    alert_rules: {
                      ...settings.alert_rules,
                      include_favorite_channels_in_instant: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-slate-900 dark:accent-slate-100 rounded"
              />
            </label>
          </section>

          {/* Provider Order */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Provider order
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Order of discovery/stats providers used by the engine and synced across niches.
              </p>
            </div>

            <ul className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
              {settings.provider_order.map((provider, idx) => (
                <li
                  key={provider}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-400 dark:text-slate-500 w-4">
                      {idx + 1}.
                    </span>
                    <span className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100">
                      {provider}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveProvider(idx, -1)}
                      aria-label={`Move ${provider} up`}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === settings.provider_order.length - 1}
                      onClick={() => moveProvider(idx, 1)}
                      aria-label={`Move ${provider} down`}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {error && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          {savedMessage && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {savedMessage}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-5 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 min-h-[42px]"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save settings'}</span>
            </button>
          </div>
        </form>
      ) : null}
    </AppShell>
  );
}
