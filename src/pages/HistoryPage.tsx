import { useState } from 'react';
import { History, Trash2, ArrowRight, Pencil, Check, X, AlertCircle } from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';
import { formatBytes, formatDate, formatTimecode } from '../utils/format';

export function HistoryPage() {
  const {
    projects,
    openProject,
    renameProject,
    removeProject,
    clearHistory,
    navigate,
  } = useStudio();

  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = projects.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      (p.videoMeta?.fileName.toLowerCase().includes(q) ?? false)
    );
  });

  const handleRename = async (id: string) => {
    if (draftTitle.trim()) {
      await renameProject(id, draftTitle);
    }
    setEditingId(null);
  };

  return (
    <StudioLayout
      title="Project History"
      subtitle="Locally persisted projects stored in your browser IndexedDB"
      actions={
        projects.length > 0 && (
          confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await clearHistory();
                  setConfirmClear(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white"
              >
                Confirm Clear All
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1.5 rounded-lg text-xs bg-black/5 dark:bg-white/[0.06]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Local History</span>
            </button>
          )
        )
      }
    >
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="cf-surface rounded-xl p-4 flex items-start gap-3 text-xs text-[#525D73] dark:text-[#929BAD]">
          <AlertCircle className="w-4 h-4 text-[#7965FF] shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Projects are saved strictly on this device in browser IndexedDB. They are not synced across devices or browsers, and clearing browser site data will remove local project history.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter projects by title or video filename…"
            aria-label="Filter projects"
            className="w-full sm:max-w-sm px-3.5 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#151B27] border border-black/10 dark:border-white/[0.08] focus:outline-none focus:border-[#7965FF]"
          />
          <span className="text-xs font-mono tabular-nums text-[#929BAD]">
            {filtered.length} of {projects.length} projects
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="cf-surface rounded-2xl p-8 text-center space-y-3">
            <History className="w-8 h-8 text-[#929BAD] mx-auto" aria-hidden="true" />
            <p className="text-sm text-[#525D73] dark:text-[#929BAD]">
              {projects.length === 0
                ? 'No local project history found.'
                : 'No projects match your filter.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('new-project')}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white"
            >
              Create New Project
            </button>
          </div>
        ) : (
          <div className="cf-surface rounded-2xl overflow-hidden divide-y divide-black/10 dark:divide-white/[0.06]">
            {filtered.map((proj) => (
              <div
                key={proj.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
              >
                <div className="space-y-1 min-w-0">
                  {editingId === proj.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        aria-label="Edit project title"
                        className="px-2.5 py-1 rounded text-sm bg-black/5 dark:bg-[#090B10] border border-white/15"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRename(proj.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRename(proj.id)}
                        aria-label="Save title"
                        className="p-1 text-[#24D6A5]"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="p-1 text-[#929BAD]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h2 className="font-display font-semibold text-base truncate">
                        {proj.title}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(proj.id);
                          setDraftTitle(proj.title);
                        }}
                        aria-label={`Rename ${proj.title}`}
                        className="p-1 text-[#929BAD] hover:text-[#F5F7FF]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums">
                    Created {formatDate(proj.createdAt)} · Updated {formatDate(proj.updatedAt)}
                  </p>
                  <p className="text-xs text-[#525D73] dark:text-[#929BAD] truncate">
                    {proj.videoMeta
                      ? `${proj.videoMeta.fileName} · ${formatBytes(proj.videoMeta.fileSize)} · ${formatTimecode(proj.videoMeta.duration)}`
                      : 'No video attached'}{' '}
                    · {proj.clips.length} clips · {proj.hasStoredBlob ? 'Video cached' : 'Metadata only'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => removeProject(proj.id)}
                    aria-label={`Delete ${proj.title}`}
                    className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openProject(
                        proj.id,
                        proj.clips.length > 0
                          ? 'clips'
                          : proj.videoMeta
                            ? 'analysis'
                            : 'upload'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5]"
                  >
                    <span>Reopen</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </StudioLayout>
  );
}
