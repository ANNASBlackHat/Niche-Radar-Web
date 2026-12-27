'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatDateTimeWib } from '@/lib/format';
import type { IdeaDoc, IdeaStage } from '@/lib/types';
import type { AuthStatus } from './AuthGate';
import AppShell from './AppShell';

interface IdeasViewProps {
  authStatus: AuthStatus;
  onRefreshAuth: () => Promise<void>;
}

const STAGES: Array<{ key: IdeaStage; label: string }> = [
  { key: 'saved', label: 'Saved' },
  { key: 'researching', label: 'Researching' },
  { key: 'scripting', label: 'Scripting' },
  { key: 'published', label: 'Published' },
];

interface EditorState {
  _id?: string;
  title_snapshot: string;
  link: string;
  stage: IdeaStage;
  hook: string;
  angle: string;
  notes: string;
  fact_check_sources_text: string;
  owner_video_url: string;
}

const EMPTY_EDITOR: EditorState = {
  title_snapshot: '',
  link: '',
  stage: 'saved',
  hook: '',
  angle: '',
  notes: '',
  fact_check_sources_text: '',
  owner_video_url: '',
};

export default function IdeasView({ authStatus, onRefreshAuth }: IdeasViewProps) {
  const [ideas, setIdeas] = useState<IdeaDoc[]>([]);
  const [loading, setLoading] = useState(authStatus.dbConfigured);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const loadIdeas = useCallback(async () => {
    if (!authStatus.dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ ideas: IdeaDoc[] }>('/api/ideas');
      setIdeas(data.ideas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ideas.');
    } finally {
      setLoading(false);
    }
  }, [authStatus.dbConfigured]);

  useEffect(() => {
    if (!authStatus.dbConfigured) return;
    let active = true;
    apiFetch<{ ideas: IdeaDoc[] }>('/api/ideas')
      .then((data) => {
        if (!active) return;
        setIdeas(data.ideas);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load ideas.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.dbConfigured]);

  const handleStageChange = async (idea: IdeaDoc, nextStage: IdeaStage) => {
    if (!idea._id || idea.stage === nextStage) return;
    const prevStage = idea.stage;
    setIdeas((list) =>
      list.map((i) => (i._id === idea._id ? { ...i, stage: nextStage } : i))
    );
    try {
      await apiFetch(`/api/ideas/${idea._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage }),
      });
    } catch {
      setIdeas((list) =>
        list.map((i) => (i._id === idea._id ? { ...i, stage: prevStage } : i))
      );
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/ideas/${id}`, { method: 'DELETE' });
      setIdeas((list) => list.filter((i) => i._id !== id));
      if (editor?._id === id) setEditor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete idea.');
    }
  };

  const openEditorForIdea = (idea: IdeaDoc) => {
    setEditorError(null);
    setEditor({
      _id: idea._id,
      title_snapshot: idea.title_snapshot || '',
      link: idea.link || '',
      stage: idea.stage,
      hook: idea.hook || '',
      angle: idea.angle || '',
      notes: idea.notes || '',
      fact_check_sources_text: idea.fact_check_sources.join('\n'),
      owner_video_url: idea.owner_video_url || '',
    });
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    setSaving(true);
    setEditorError(null);
    const sources = editor.fact_check_sources_text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editor._id) {
        await apiFetch(`/api/ideas/${editor._id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title_snapshot: editor.title_snapshot,
            link: editor.link,
            stage: editor.stage,
            hook: editor.hook,
            angle: editor.angle,
            notes: editor.notes,
            fact_check_sources: sources,
            owner_video_url: editor.owner_video_url,
          }),
        });
      } else {
        await apiFetch('/api/ideas', {
          method: 'POST',
          body: JSON.stringify({
            title_snapshot: editor.title_snapshot,
            link: editor.link,
            stage: editor.stage,
            hook: editor.hook,
            angle: editor.angle,
            notes: editor.notes,
            fact_check_sources: sources,
            owner_video_url: editor.owner_video_url,
          }),
        });
      }
      setEditor(null);
      await loadIdeas();
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Failed to save idea.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Ideas"
      description="Develop hooks, angles, and fact-check sources from saved videos. Your writing and links persist past the 30-day API retention window."
      authStatus={authStatus}
      onSignedOut={onRefreshAuth}
      headerAction={
        <button
          type="button"
          disabled={!authStatus.dbConfigured}
          onClick={() => {
            setEditorError(null);
            setEditor({ ...EMPTY_EDITOR });
          }}
          className="inline-flex items-center gap-2 rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New idea</span>
        </button>
      }
    >
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {STAGES.map((s) => (
            <div
              key={s.key}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 h-48 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-6 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {STAGES.map((stage) => {
            const stageIdeas = ideas.filter((i) => i.stage === stage.key);
            return (
              <section
                key={stage.key}
                aria-label={stage.label}
                className="bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg p-3"
              >
                <div className="flex items-center justify-between px-1 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {stage.label}
                  </h2>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {stageIdeas.length}
                  </span>
                </div>

                <div className="mt-3 space-y-2.5">
                  {stageIdeas.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 px-1 py-4 text-center">
                      No ideas in {stage.label.toLowerCase()}.
                    </p>
                  ) : (
                    stageIdeas.map((idea) => (
                      <article
                        key={idea._id}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {idea.title_snapshot || idea.hook || 'Untitled idea'}
                          </h3>
                          <button
                            type="button"
                            onClick={() => openEditorForIdea(idea)}
                            aria-label="Edit idea"
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {idea.hook && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              Hook:
                            </span>{' '}
                            {idea.hook}
                          </p>
                        )}
                        {idea.angle && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              Angle:
                            </span>{' '}
                            {idea.angle}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {idea.link && (
                            <a
                              href={idea.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2"
                            >
                              <span>Source video</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                          {idea.owner_video_url && (
                            <a
                              href={idea.owner_video_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 underline underline-offset-2"
                            >
                              <span>Published link</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <select
                            value={idea.stage}
                            onChange={(e) =>
                              handleStageChange(idea, e.target.value as IdeaStage)
                            }
                            aria-label="Move idea stage"
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                          >
                            {STAGES.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                            {formatDateTimeWib(idea.updated_at).replace(' WIB', '')}
                          </span>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Modal Editor */}
      {editor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editor._id ? 'Edit idea' : 'Create idea'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/70 p-4"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editor._id ? 'Edit idea' : 'New idea'}
              </h2>
              <button
                type="button"
                onClick={() => setEditor(null)}
                aria-label="Close editor"
                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditor} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Title / Working headline
                </label>
                <input
                  type="text"
                  value={editor.title_snapshot}
                  onChange={(e) =>
                    setEditor({ ...editor, title_snapshot: e.target.value })
                  }
                  placeholder="Working title or source snapshot"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stage
                  </label>
                  <select
                    value={editor.stage}
                    onChange={(e) =>
                      setEditor({ ...editor, stage: e.target.value as IdeaStage })
                    }
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  >
                    {STAGES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Source video link
                  </label>
                  <input
                    type="url"
                    value={editor.link}
                    onChange={(e) => setEditor({ ...editor, link: e.target.value })}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Hook
                </label>
                <textarea
                  rows={2}
                  value={editor.hook}
                  onChange={(e) => setEditor({ ...editor, hook: e.target.value })}
                  placeholder="Opening 15-second hook or tension..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Angle
                </label>
                <textarea
                  rows={2}
                  value={editor.angle}
                  onChange={(e) => setEditor({ ...editor, angle: e.target.value })}
                  placeholder="What makes your take distinct?"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={editor.notes}
                  onChange={(e) => setEditor({ ...editor, notes: e.target.value })}
                  placeholder="Outline, key beats, or production notes..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Fact-check sources (one per line)
                </label>
                <textarea
                  rows={2}
                  value={editor.fact_check_sources_text}
                  onChange={(e) =>
                    setEditor({ ...editor, fact_check_sources_text: e.target.value })
                  }
                  placeholder="https://arxiv.org/..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Your published video URL
                </label>
                <input
                  type="url"
                  value={editor.owner_video_url}
                  onChange={(e) =>
                    setEditor({ ...editor, owner_video_url: e.target.value })
                  }
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
                />
              </div>

              {editorError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {editorError}
                </p>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                {editor._id ? (
                  <button
                    type="button"
                    onClick={() => handleDelete(editor._id!)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:text-red-900 dark:hover:text-red-300 py-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete idea</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditor(null)}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save idea'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
