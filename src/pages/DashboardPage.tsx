import { useState } from 'react';
import {
  FolderPlus,
  Upload,
  Link2,
  Video,
  Film,
  Trash2,
  ArrowRight,
  Pencil,
  Check,
  X,
  HardDrive,
  Cpu,
  Globe,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';
import { formatBytes, formatDate, formatTimecode } from '../utils/format';
import { WHISPER_MODELS } from '../engine/transcription';

export function DashboardPage() {
  const {
    projects,
    navigate,
    setUploadMode,
    openProject,
    renameProject,
    removeProject,
    storageEstimate,
    capabilities,
    modelStatuses,
  } = useStudio();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const allClips = projects.flatMap((p) =>
    p.clips.map((c) => ({ clip: c, project: p }))
  );

  const downloadedModelsCount = WHISPER_MODELS.filter(
    (m) => modelStatuses[m.id]?.downloaded
  ).length;

  const startRename = (id: string, current: string) => {
    setEditingId(id);
    setDraftTitle(current);
  };

  const commitRename = async (id: string) => {
    if (draftTitle.trim()) {
      await renameProject(id, draftTitle);
    }
    setEditingId(null);
  };

  return (
    <StudioLayout
      title="Dashboard"
      subtitle="Local workspace, recent projects, model cache, and browser runtime readiness"
      actions={
        <button
          type="button"
          onClick={() => navigate('new-project')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors whitespace-nowrap"
        >
          <FolderPlus className="w-4 h-4" aria-hidden="true" />
          <span>New Project</span>
        </button>
      }
    >
      <div className="space-y-8">
        {/* Quick Entry Actions */}
        <section aria-label="Quick actions" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => navigate('new-project')}
            className="cf-surface rounded-xl p-5 text-left hover:border-[#7965FF]/50 transition-colors flex items-start gap-4"
          >
            <div className="p-2.5 rounded-lg bg-[#7965FF]/15 text-[#7965FF] shrink-0">
              <FolderPlus className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">New Project</h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-1">
                Configure clip duration, language, and framing defaults.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setUploadMode('file');
              navigate('upload');
            }}
            className="cf-surface rounded-xl p-5 text-left hover:border-[#7965FF]/50 transition-colors flex items-start gap-4"
          >
            <div className="p-2.5 rounded-lg bg-[#24D6A5]/15 text-[#24D6A5] shrink-0">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">Upload Video</h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-1">
                Import MP4, MOV, WebM, or MKV directly from disk.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setUploadMode('url');
              navigate('upload');
            }}
            className="cf-surface rounded-xl p-5 text-left hover:border-[#7965FF]/50 transition-colors flex items-start gap-4"
          >
            <div className="p-2.5 rounded-lg bg-[#24D6A5]/15 text-[#24D6A5] shrink-0">
              <Link2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">Direct Video URL</h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-1">
                Fetch CORS-enabled MP4/WebM links into OPFS locally.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setUploadMode('embed');
              navigate('upload');
            }}
            className="cf-surface rounded-xl p-5 text-left hover:border-[#7965FF]/50 transition-colors flex items-start gap-4"
          >
            <div className="p-2.5 rounded-lg bg-[#7965FF]/15 text-[#7965FF] shrink-0">
              <Globe className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">Embed &amp; Capture</h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-1">
                Load supported embeds, pick clip timestamps, and capture with consent.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('recorder')}
            className="cf-surface rounded-xl p-5 text-left hover:border-[#7965FF]/50 transition-colors flex items-start gap-4"
          >
            <div className="p-2.5 rounded-lg bg-[#7965FF]/15 text-[#7965FF] shrink-0">
              <Video className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">Record Video</h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-1">
                Capture camera, mic, or screen locally via MediaRecorder.
              </p>
            </div>
          </button>
        </section>

        {/* System Status Row */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="cf-surface rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#7965FF]" aria-hidden="true" />
                Local Storage Usage
              </h2>
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="text-xs text-[#7965FF] hover:underline"
              >
                Manage
              </button>
            </div>
            {storageEstimate.supported ? (
              <div className="space-y-2">
                <p className="text-xl font-display font-bold tabular-nums">
                  {formatBytes(storageEstimate.usageBytes)}
                </p>
                <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums">
                  Quota: {formatBytes(storageEstimate.quotaBytes)} · {projects.length} local projects
                </p>
                <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#24D6A5]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          2,
                          storageEstimate.quotaBytes > 0
                            ? (storageEstimate.usageBytes / storageEstimate.quotaBytes) * 100
                            : 0
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#525D73] dark:text-[#929BAD]">
                Storage quota API unavailable in this browser.
              </p>
            )}
          </div>

          <div className="cf-surface rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Speech Model Status</h2>
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="text-xs text-[#7965FF] hover:underline"
              >
                Model Manager
              </button>
            </div>
            <p className="text-xl font-display font-bold tabular-nums">
              {downloadedModelsCount} / {WHISPER_MODELS.length} Cached
            </p>
            <p className="text-xs text-[#525D73] dark:text-[#929BAD] leading-relaxed">
              {downloadedModelsCount > 0
                ? 'Local Whisper model weights ready in Cache API for offline transcription.'
                : 'No speech model downloaded yet. Download a model on demand in Settings or AI Analysis.'}
            </p>
          </div>

          <div className="cf-surface rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#24D6A5]" aria-hidden="true" />
                Browser Compatibility
              </h2>
              <button
                type="button"
                onClick={() => navigate('privacy')}
                className="text-xs text-[#7965FF] hover:underline"
              >
                Details
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#525D73] dark:text-[#929BAD]">WebAssembly</span>
                <span className={capabilities.webAssembly ? 'text-[#24D6A5]' : 'text-rose-400'}>
                  {capabilities.webAssembly ? 'Ready' : 'No'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525D73] dark:text-[#929BAD]">IndexedDB</span>
                <span className={capabilities.indexedDB ? 'text-[#24D6A5]' : 'text-rose-400'}>
                  {capabilities.indexedDB ? 'Ready' : 'No'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525D73] dark:text-[#929BAD]">OPFS</span>
                <span className={capabilities.opfs ? 'text-[#24D6A5]' : 'text-amber-400'}>
                  {capabilities.opfs ? 'Ready' : 'Fallback'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525D73] dark:text-[#929BAD]">Screen Cap</span>
                <span className={capabilities.getDisplayMedia ? 'text-[#24D6A5]' : 'text-amber-400'}>
                  {capabilities.getDisplayMedia ? 'Ready' : 'No'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525D73] dark:text-[#929BAD]">MediaRecorder</span>
                <span className={capabilities.mediaRecorder ? 'text-[#24D6A5]' : 'text-rose-400'}>
                  {capabilities.mediaRecorder ? 'Ready' : 'No'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525D73] dark:text-[#929BAD]">WebCodecs</span>
                <span className={capabilities.webCodecs ? 'text-[#24D6A5]' : 'text-amber-400'}>
                  {capabilities.webCodecs ? 'Supported' : 'Fallback'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Recent Projects */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg">Recent Projects</h2>
            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('history')}
                className="text-xs font-medium text-[#7965FF] hover:underline"
              >
                View All History
              </button>
            )}
          </div>

          {projects.length === 0 ? (
            <div className="cf-surface rounded-xl p-8 text-center space-y-3">
              <Film className="w-8 h-8 text-[#929BAD] mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="font-display font-semibold text-base">No local projects yet</h3>
                <p className="text-sm text-[#525D73] dark:text-[#929BAD] max-w-md mx-auto">
                  Start by creating a project, uploading a video from your computer, or recording directly in the browser studio.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('upload')}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors"
                >
                  Upload Video
                </button>
                <button
                  type="button"
                  onClick={() => navigate('recorder')}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors"
                >
                  Open Recording Studio
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.slice(0, 6).map((proj) => (
                <div
                  key={proj.id}
                  className="cf-surface rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    {editingId === proj.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          aria-label="Project title"
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-md text-sm bg-black/5 dark:bg-[#090B10] border border-white/15 focus:outline-none focus:border-[#7965FF]"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(proj.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(proj.id)}
                          aria-label={`Save name for ${proj.title}`}
                          className="p-1.5 text-[#24D6A5] hover:bg-white/5 rounded-md"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="p-1.5 text-[#929BAD] hover:bg-white/5 rounded-md"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display font-semibold text-base truncate">
                          {proj.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => startRename(proj.id, proj.title)}
                          aria-label={`Rename ${proj.title}`}
                          className="p-1 text-[#929BAD] hover:text-[#F5F7FF] rounded-md shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <p className="text-xs text-[#525D73] dark:text-[#929BAD] truncate">
                      {proj.videoMeta
                        ? `${proj.videoMeta.fileName} · ${formatTimecode(proj.videoMeta.duration)}`
                        : 'No video attached'}
                    </p>
                    <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums">
                      {proj.clips.length} clips · Edited {formatDate(proj.updatedAt)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-black/10 dark:border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => removeProject(proj.id)}
                      aria-label={`Delete project ${proj.title}`}
                      className="p-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7965FF]/15 text-[#6852F5] dark:text-[#F5F7FF] hover:bg-[#7965FF]/25 transition-colors"
                    >
                      <span>Open</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Previously Generated Clips */}
        <section className="space-y-4">
          <h2 className="font-display font-bold text-lg">Previously Generated Clips</h2>
          {allClips.length === 0 ? (
            <div className="cf-surface rounded-xl p-6 text-sm text-[#525D73] dark:text-[#929BAD]">
              Generated clips from your analyzed videos will appear here for quick editing and export.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {allClips.slice(0, 8).map(({ clip, project }) => (
                <div key={clip.id} className="cf-surface rounded-xl overflow-hidden flex flex-col">
                  <div className="aspect-video bg-[#090B10] relative flex items-center justify-center">
                    {clip.thumbnailDataUrl ? (
                      <img
                        src={clip.thumbnailDataUrl}
                        alt={clip.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-6 h-6 text-[#929BAD]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-semibold truncate">{clip.title}</h3>
                      <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 font-mono tabular-nums">
                        {formatTimecode(clip.endTime - clip.startTime)} · {project.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openProject(project.id, 'editor')}
                      className="w-full px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors"
                    >
                      Open in Editor
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </StudioLayout>
  );
}
