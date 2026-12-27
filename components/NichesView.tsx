'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatCompactNumber } from '@/lib/format';
import type {
  ChannelDoc,
  ChannelStatus,
  KeywordDoc,
  NicheDoc,
  NicheThresholds,
} from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';

interface NichesViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

interface PreviewItem {
  video_id: string;
  title: string;
  channel_title: string;
  current_status: string;
  passes: boolean;
  rationale: string;
}

interface SimulationResult {
  evaluatedCount: number;
  baselineAlerts: number;
  simulatedAlerts: number;
  newlyIncluded: number;
  newlyFiltered: number;
  sampleChanges: Array<{
    video_id: string;
    title: string;
    change: 'added' | 'removed';
    failedRules: string[];
  }>;
}

const DEFAULT_THRESHOLDS: NicheThresholds = {
  min_views: 5000,
  min_views_per_hour: 150,
  max_age_hours: 168,
  min_views_to_subs_ratio: 0.5,
  min_duration_seconds: 180,
  max_duration_seconds: 3600,
};

export default function NichesView({ authStatus, onRefreshAuth }: NichesViewProps) {
  const [niches, setNiches] = useState<NicheDoc[]>([]);
  const [keywords, setKeywords] = useState<KeywordDoc[]>([]);
  const [channels, setChannels] = useState<ChannelDoc[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [sentence, setSentence] = useState('');
  const [language, setLanguage] = useState('en');
  const [format, setFormat] = useState('long');
  const [blocklistText, setBlocklistText] = useState('');
  const [explorationShare, setExplorationShare] = useState(0.1);
  const [thresholds, setThresholds] = useState<NicheThresholds>(DEFAULT_THRESHOLDS);
  const [savingNiche, setSavingNiche] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [showNewNiche, setShowNewNiche] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newName, setNewName] = useState('');
  const [newSentence, setNewSentence] = useState('');
  const [newSeeds, setNewSeeds] = useState('');

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResults, setPreviewResults] = useState<PreviewItem[] | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const [newKeywordTerm, setNewKeywordTerm] = useState('');
  const [newKeywordOrigin, setNewKeywordOrigin] = useState<'seed' | 'algorithm'>('seed');
  const [keywordError, setKeywordError] = useState<string | null>(null);

  const [channelStatusFilter, setChannelStatusFilter] = useState<string>('all');

  const syncFormFromNiche = useCallback((n: NicheDoc) => {
    setName(n.name);
    setSentence(n.sentence);
    setLanguage(n.language || 'en');
    setFormat(n.format || 'long');
    setBlocklistText((n.blocklist_terms || []).join(', '));
    setExplorationShare(
      typeof n.exploration_share === 'number' ? n.exploration_share : 0.1
    );
    const f = n.filters || {};
    setThresholds({
      min_views: typeof f.min_views === 'number' ? f.min_views : 5000,
      min_views_per_hour:
        typeof f.min_views_per_hour === 'number' ? f.min_views_per_hour : 150,
      max_age_hours: typeof f.max_age_hours === 'number' ? f.max_age_hours : 168,
      min_views_to_subs_ratio:
        typeof f.min_views_to_subs_ratio === 'number' ? f.min_views_to_subs_ratio : 0.5,
      min_duration_seconds:
        typeof f.min_duration_seconds === 'number' ? f.min_duration_seconds : 180,
      max_duration_seconds:
        typeof f.max_duration_seconds === 'number' ? f.max_duration_seconds : 3600,
    });
    setPreviewResults(null);
    setSimResult(null);
    setSaveMessage(null);
  }, []);

  const loadData = useCallback(async () => {
    if (!authStatus.dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [nicheData, chanData] = await Promise.all([
        apiFetch<{ niches: NicheDoc[]; keywords: KeywordDoc[] }>('/api/niches'),
        apiFetch<{ channels: ChannelDoc[] }>('/api/channels'),
      ]);
      setNiches(nicheData.niches);
      setKeywords(nicheData.keywords);
      setChannels(chanData.channels);

      if (nicheData.niches.length > 0) {
        const activeKey =
          selectedKey && nicheData.niches.some((n) => n.key === selectedKey)
            ? selectedKey
            : nicheData.niches[0].key;
        setSelectedKey(activeKey);
        const target = nicheData.niches.find((n) => n.key === activeKey);
        if (target) syncFormFromNiche(target);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load niches.');
    } finally {
      setLoading(false);
    }
  }, [authStatus.dbConfigured, selectedKey, syncFormFromNiche]);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    Promise.all([
      apiFetch<{ niches: NicheDoc[]; keywords: KeywordDoc[] }>('/api/niches'),
      apiFetch<{ channels: ChannelDoc[] }>('/api/channels'),
    ])
      .then(([nicheData, chanData]) => {
        if (!active) return;
        setNiches(nicheData.niches);
        setKeywords(nicheData.keywords);
        setChannels(chanData.channels);
        if (nicheData.niches.length > 0) {
          const first = nicheData.niches[0];
          setSelectedKey(first.key);
          syncFormFromNiche(first);
        }
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load niches.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured, syncFormFromNiche]);

  const handleSelectNiche = (key: string) => {
    setSelectedKey(key);
    const found = niches.find((n) => n.key === key);
    if (found) syncFormFromNiche(found);
  };

  const handleCreateNiche = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const seeds = newSeeds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ niche: NicheDoc }>('/api/niches', {
        method: 'POST',
        body: JSON.stringify({
          key: newKey,
          name: newName,
          sentence: newSentence,
          seed_keywords: seeds,
        }),
      });
      setShowNewNiche(false);
      setNewKey('');
      setNewName('');
      setNewSentence('');
      setNewSeeds('');
      setSelectedKey(res.niche.key);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create niche.');
    }
  };

  const handleSaveNiche = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKey) return;
    setSavingNiche(true);
    setSaveMessage(null);
    setError(null);
    try {
      const blocklist_terms = blocklistText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch(`/api/niches/${encodeURIComponent(selectedKey)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          sentence,
          language,
          format,
          blocklist_terms,
          exploration_share: explorationShare,
          filters: thresholds,
        }),
      });
      setSaveMessage('Niche configuration saved and logged to changelog.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save niche.');
    } finally {
      setSavingNiche(false);
    }
  };

  const handlePreviewSentence = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const data = await apiFetch<{ results: PreviewItem[]; message?: string }>(
        '/api/niches/preview',
        {
          method: 'POST',
          body: JSON.stringify({ nicheKey: selectedKey, sentence }),
        }
      );
      setPreviewResults(data.results);
      if (data.message && data.results.length === 0) {
        setPreviewError(data.message);
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSimulate = async () => {
    setSimLoading(true);
    setSimError(null);
    try {
      const data = await apiFetch<SimulationResult>('/api/niches/simulate', {
        method: 'POST',
        body: JSON.stringify({
          nicheKey: selectedKey,
          candidateThresholds: thresholds,
        }),
      });
      setSimResult(data);
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setSimLoading(false);
    }
  };

  const handleAddKeyword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKey || !newKeywordTerm.trim()) return;
    setKeywordError(null);
    try {
      const res = await apiFetch<{ keyword: KeywordDoc }>('/api/niches/keywords', {
        method: 'POST',
        body: JSON.stringify({
          niche: selectedKey,
          term: newKeywordTerm.trim(),
          origin: newKeywordOrigin,
        }),
      });
      setKeywords((prev) => [res.keyword, ...prev]);
      setNewKeywordTerm('');
    } catch (err) {
      setKeywordError(err instanceof Error ? err.message : 'Could not add keyword.');
    }
  };

  const handleToggleKeyword = async (kw: KeywordDoc) => {
    setKeywordError(null);
    try {
      await apiFetch('/api/niches/keywords', {
        method: 'PATCH',
        body: JSON.stringify({
          niche: kw.niche,
          term: kw.term,
          active: !kw.active,
        }),
      });
      setKeywords((prev) =>
        prev.map((item) =>
          item.niche === kw.niche && item.term === kw.term
            ? { ...item, active: !kw.active }
            : item
        )
      );
    } catch (err) {
      setKeywordError(err instanceof Error ? err.message : 'Failed to toggle keyword.');
    }
  };

  const handleDeleteKeyword = async (kw: KeywordDoc) => {
    setKeywordError(null);
    try {
      const params = new URLSearchParams({ niche: kw.niche, term: kw.term });
      await apiFetch(`/api/niches/keywords?${params.toString()}`, {
        method: 'DELETE',
      });
      setKeywords((prev) =>
        prev.filter((item) => !(item.niche === kw.niche && item.term === kw.term))
      );
    } catch (err) {
      setKeywordError(err instanceof Error ? err.message : 'Failed to delete keyword.');
    }
  };

  const handleChannelStatus = async (channelId: string, nextStatus: ChannelStatus) => {
    try {
      await apiFetch(`/api/channels/${encodeURIComponent(channelId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setChannels((prev) =>
        prev.map((ch) =>
          ch.channel_id === channelId ? { ...ch, status: nextStatus } : ch
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update channel status.');
    }
  };

  const activeNicheKeywords = keywords.filter((k) => k.niche === selectedKey);
  const filteredChannels = channels.filter((c) => {
    const nicheMatches = !selectedKey || !c.niche || c.niche === selectedKey;
    const statusMatches =
      channelStatusFilter === 'all' || c.status === channelStatusFilter;
    return nicheMatches && statusMatches;
  });

  const inputClass =
    'w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none';

  return (
    <AppShell
      title="Niches"
      description="Tune niche descriptions with Gemini preview, calibrate bounded thresholds with live simulation, and manage keywords and channels."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
      headerAction={
        <button
          type="button"
          disabled={!authStatus.dbConfigured}
          onClick={() => setShowNewNiche((s) => !s)}
          className="inline-flex items-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New niche</span>
        </button>
      }
    >
      {showNewNiche && (
        <form
          onSubmit={handleCreateNiche}
          className="mb-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Create new niche
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Niche key (slug)
              </label>
              <input
                type="text"
                required
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="space_science"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Display name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Space & Astrophysics"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Niche sentence
            </label>
            <input
              type="text"
              value={newSentence}
              onChange={(e) => setNewSentence(e.target.value)}
              placeholder="Deep-dive explainers on astronomy discoveries, orbital missions, and physics."
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Seed keywords (comma-separated)
            </label>
            <input
              type="text"
              value={newSeeds}
              onChange={(e) => setNewSeeds(e.target.value)}
              placeholder="james webb, starship launch, exoplanet"
              className={inputClass}
            />
          </div>
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowNewNiche(false)}
              className="rounded-md border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
            >
              Create niche
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="mb-5 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-4 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 animate-pulse h-64" />
      ) : niches.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No niches configured yet
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create your first niche above to seed keywords and thresholds into MongoDB.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Niche Selector Tabs */}
          <div
            role="tablist"
            aria-label="Select niche"
            className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3"
          >
            {niches.map((n) => (
              <button
                key={n.key}
                role="tab"
                type="button"
                aria-selected={selectedKey === n.key}
                onClick={() => handleSelectNiche(n.key)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedKey === n.key
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {n.name}
              </button>
            ))}
          </div>

          <form onSubmit={handleSaveNiche} className="space-y-6">
            {/* Sentence & Gemini Preview */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Niche sentence & preview
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Test how recent stored videos classify against your niche sentence before saving.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={previewLoading || !sentence.trim()}
                  onClick={handlePreviewSentence}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-900 dark:hover:bg-slate-100 hover:text-white dark:hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {previewLoading ? 'Evaluating...' : 'Preview against recent videos'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Niche name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Language
                  </label>
                  <input
                    type="text"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Format
                  </label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                    className={inputClass}
                  >
                    <option value="long">Long-form</option>
                    <option value="shorts">Shorts</option>
                    <option value="both">Both</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target niche sentence
                </label>
                <textarea
                  rows={2}
                  value={sentence}
                  onChange={(e) => setSentence(e.target.value)}
                  placeholder="Describe the editorial focus and audience of this niche in one clear sentence."
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Blocklist terms (comma-separated)
                </label>
                <input
                  type="text"
                  value={blocklistText}
                  onChange={(e) => setBlocklistText(e.target.value)}
                  placeholder="reaction, livestream, compilation"
                  className={inputClass}
                />
              </div>

              {previewError && (
                <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                  {previewError}
                </p>
              )}

              {previewResults && previewResults.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Gemini preview ({previewResults.length} recent videos)</span>
                    <span className="tabular-nums">
                      {previewResults.filter((r) => r.passes).length} pass ·{' '}
                      {previewResults.filter((r) => !r.passes).length} fail
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-72 overflow-y-auto">
                    {previewResults.map((item) => (
                      <div
                        key={item.video_id}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.channel_title} · {item.rationale}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                            item.passes
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {item.passes ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{item.passes ? 'Pass' : 'Fail'}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Thresholds & Simulator */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Thresholds & simulator
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Adjust bounded thresholds and simulate how many alerts the last 30 days of stored videos would produce.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={simLoading}
                  onClick={handleSimulate}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap min-h-[38px]"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{simLoading ? 'Simulating...' : 'Simulate thresholds'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 tabular-nums">
                <div>
                  <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span>Min views</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      0 – 5M
                    </span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000000}
                    step={500}
                    value={thresholds.min_views}
                    onChange={(e) =>
                      setThresholds({ ...thresholds, min_views: Number(e.target.value) })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span>Min views / hour</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      0 – 100K
                    </span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    step={10}
                    value={thresholds.min_views_per_hour}
                    onChange={(e) =>
                      setThresholds({
                        ...thresholds,
                        min_views_per_hour: Number(e.target.value),
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span>Max age (hours)</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      1 – 720h
                    </span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    step={6}
                    value={thresholds.max_age_hours}
                    onChange={(e) =>
                      setThresholds({
                        ...thresholds,
                        max_age_hours: Number(e.target.value),
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span>Min views / subs ratio</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      0 – 50x
                    </span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.1}
                    value={thresholds.min_views_to_subs_ratio}
                    onChange={(e) =>
                      setThresholds({
                        ...thresholds,
                        min_views_to_subs_ratio: Number(e.target.value),
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span>Min duration (sec)</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      0 – 7200s
                    </span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={7200}
                    step={30}
                    value={thresholds.min_duration_seconds}
                    onChange={(e) =>
                      setThresholds({
                        ...thresholds,
                        min_duration_seconds: Number(e.target.value),
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span>Wildcard exploration share</span>
                    <span className="font-mono text-slate-900 dark:text-slate-100">
                      {Math.round(explorationShare * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.02}
                    value={explorationShare}
                    onChange={(e) => setExplorationShare(Number(e.target.value))}
                    className="w-full mt-2 accent-slate-900 dark:accent-slate-100"
                  />
                </div>
              </div>

              {simError && (
                <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                  {simError}
                </p>
              )}

              {simResult && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Stored videos (30d)
                      </p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {simResult.evaluatedCount}
                      </p>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Saved baseline alerts
                      </p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {simResult.baselineAlerts}
                      </p>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Simulated alerts
                      </p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {simResult.simulatedAlerts}
                      </p>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Delta</p>
                      <p className="mt-1 text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
                        +{simResult.newlyIncluded} / -{simResult.newlyFiltered}
                      </p>
                    </div>
                  </div>

                  {simResult.sampleChanges.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                      {simResult.sampleChanges.map((item) => (
                        <div
                          key={item.video_id}
                          className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="truncate text-slate-800 dark:text-slate-200">
                            {item.title}
                          </span>
                          <span
                            className={`font-medium shrink-0 ${
                              item.change === 'added'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {item.change === 'added'
                              ? 'Would pass'
                              : `Filtered (${item.failedRules.join(', ')})`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                {saveMessage ? (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {saveMessage}
                  </p>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={savingNiche}
                  className="rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 min-h-[40px]"
                >
                  {savingNiche ? 'Saving...' : 'Save niche configuration'}
                </button>
              </div>
            </section>
          </form>

          {/* Keywords Management */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Keywords
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Thompson sampling win/loss scores per keyword. Seed keywords cannot be deleted—pause them instead.
              </p>
            </div>

            <form onSubmit={handleAddKeyword} className="flex flex-wrap gap-2.5">
              <input
                type="text"
                required
                value={newKeywordTerm}
                onChange={(e) => setNewKeywordTerm(e.target.value)}
                placeholder="Add search term..."
                className="flex-1 min-w-[200px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <select
                value={newKeywordOrigin}
                onChange={(e) =>
                  setNewKeywordOrigin(e.target.value as 'seed' | 'algorithm')
                }
                aria-label="Keyword origin"
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="seed">Seed</option>
                <option value="algorithm">Algorithm</option>
              </select>
              <button
                type="submit"
                className="rounded-md border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-900 dark:hover:bg-slate-100 hover:text-white dark:hover:text-slate-900 whitespace-nowrap"
              >
                Add keyword
              </button>
            </form>

            {keywordError && (
              <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                {keywordError}
              </p>
            )}

            {activeNicheKeywords.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No keywords recorded for this niche yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Term</th>
                      <th className="py-2 pr-4 font-medium">Origin</th>
                      <th className="py-2 pr-4 font-medium text-right">Score</th>
                      <th className="py-2 pr-4 font-medium text-right">Hop</th>
                      <th className="py-2 pr-4 font-medium">State</th>
                      <th className="py-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {activeNicheKeywords.map((kw) => {
                      const total = kw.wins + kw.losses;
                      const score = total > 0 ? Math.round((kw.wins / total) * 100) : 50;
                      return (
                        <tr key={`${kw.niche}:${kw.term}`} className="h-10">
                          <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">
                            {kw.term}
                          </td>
                          <td className="py-2 pr-4 text-xs text-slate-600 dark:text-slate-400">
                            {kw.origin}
                          </td>
                          <td className="py-2 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                            {score}% ({kw.wins.toFixed(1)}/{kw.losses.toFixed(1)})
                          </td>
                          <td className="py-2 pr-4 text-right font-mono text-xs text-slate-600 dark:text-slate-400">
                            {kw.hop}
                          </td>
                          <td className="py-2 pr-4 text-xs font-medium">
                            <span
                              className={
                                kw.active
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {kw.active ? 'Active' : 'Paused'}
                            </span>
                          </td>
                          <td className="py-2 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleKeyword(kw)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                {kw.active ? (
                                  <>
                                    <Pause className="w-3 h-3" aria-hidden="true" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3" aria-hidden="true" />
                                    <span>Resume</span>
                                  </>
                                )}
                              </button>

                              {kw.origin === 'seed' ? (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 px-1">
                                  Seed locked
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteKeyword(kw)}
                                  aria-label={`Delete ${kw.term}`}
                                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Channels Management */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Channels
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Candidates promote to watched automatically at 2 useful videos, or set status manually.
                </p>
              </div>
              <select
                value={channelStatusFilter}
                onChange={(e) => setChannelStatusFilter(e.target.value)}
                aria-label="Filter channels by status"
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="all">All statuses</option>
                <option value="favorite">Favorite</option>
                <option value="watched">Watched</option>
                <option value="candidate">Candidate</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>

            {filteredChannels.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No channels match this filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Channel</th>
                      <th className="py-2 pr-4 font-medium text-right">Subs</th>
                      <th className="py-2 pr-4 font-medium text-right">Median views</th>
                      <th className="py-2 pr-4 font-medium text-right">Useful</th>
                      <th className="py-2 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {filteredChannels.map((ch) => (
                      <tr key={ch.channel_id} className="h-10">
                        <td className="py-2 pr-4">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {ch.title || ch.channel_id}
                          </span>
                          {ch.handle && (
                            <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                              {ch.handle}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                          {formatCompactNumber(ch.subscriber_count)}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                          {formatCompactNumber(ch.recent_median_views)}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300">
                          {ch.useful_video_count ?? 0}
                        </td>
                        <td className="py-2 text-right">
                          <select
                            value={ch.status}
                            onChange={(e) =>
                              handleChannelStatus(
                                ch.channel_id,
                                e.target.value as ChannelStatus
                              )
                            }
                            aria-label={`Status for ${ch.title || ch.channel_id}`}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
                          >
                            <option value="candidate">Candidate</option>
                            <option value="watched">Watched</option>
                            <option value="favorite">Favorite</option>
                            <option value="blocked">Blocked</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
