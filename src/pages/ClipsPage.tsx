import { useState } from 'react';
import {
  Film,
  Play,
  Sliders,
  Pencil,
  Copy,
  Trash2,
  Download,
  Plus,
  Check,
  X,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';
import { formatTimecode, generateId } from '../utils/format';
import { buildDefaultClipStyle } from '../storage/database';
import { sliceCuesForClip } from '../engine/subtitle-engine';
import type { GeneratedClip } from '../types';

export function ClipsPage() {
  const {
    activeProject,
    sourceUrl,
    settings,
    updateActiveProject,
    navigate,
    addToast,
  } = useStudio();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [previewClip, setPreviewClip] = useState<GeneratedClip | null>(null);

  if (!activeProject) {
    return (
      <StudioLayout title="Generated Clips">
        <div className="cf-surface rounded-xl p-8 text-center space-y-3">
          <p className="text-sm text-[#525D73] dark:text-[#929BAD]">
            No active project selected. Create a project or open one from Dashboard.
          </p>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white"
          >
            Go to Dashboard
          </button>
        </div>
      </StudioLayout>
    );
  }

  const handleOpenEditor = async (clipId: string) => {
    await updateActiveProject((prev) => ({ ...prev, activeClipId: clipId }));
    navigate('editor');
  };

  const handleOpenExport = async (clipId: string) => {
    await updateActiveProject((prev) => ({ ...prev, activeClipId: clipId }));
    navigate('export');
  };

  const handleRename = async (clipId: string) => {
    const clean = draftTitle.trim();
    if (clean) {
      await updateActiveProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) => (c.id === clipId ? { ...c, title: clean } : c)),
      }));
    }
    setEditingId(null);
  };

  const handleDuplicate = async (clip: GeneratedClip) => {
    const copy: GeneratedClip = {
      ...clip,
      id: generateId('clip'),
      title: `${clip.title} (Copy)`,
      exportStatus: 'not-exported',
    };
    await updateActiveProject((prev) => ({
      ...prev,
      clips: [...prev.clips, copy],
    }));
    addToast({ type: 'success', title: 'Clip duplicated' });
  };

  const handleDelete = async (clipId: string) => {
    await updateActiveProject((prev) => {
      const nextClips = prev.clips.filter((c) => c.id !== clipId);
      return {
        ...prev,
        clips: nextClips,
        activeClipId: prev.activeClipId === clipId ? nextClips[0]?.id ?? null : prev.activeClipId,
      };
    });
    addToast({ type: 'info', title: 'Clip removed' });
  };

  const handleAddBlankClip = async () => {
    if (!activeProject.videoMeta) {
      navigate('upload');
      return;
    }
    const dur = Math.min(30, Math.max(3, activeProject.videoMeta.duration));
    const clipId = generateId('clip');
    const newClip: GeneratedClip = {
      id: clipId,
      projectId: activeProject.id,
      title: `Custom Clip ${activeProject.clips.length + 1}`,
      startTime: 0,
      endTime: Number(dur.toFixed(2)),
      thumbnailDataUrl: null,
      crop: {
        mode: settings.defaultCropMode,
        manualX: 0.5,
        manualY: 0.5,
        zoom: 1,
        backgroundColor: '#090B10',
        faceKeyframes: [],
      },
      subtitleStyle: buildDefaultClipStyle(settings),
      cues: sliceCuesForClip(activeProject.transcript, 0, dur, false),
      analysisMeta: {
        score: 100,
        reasons: ['User-created segment'],
        speechDensity: 0,
        audioEnergy: 0,
        sceneAligned: false,
        hasFace: false,
      },
      exportStatus: 'not-exported',
    };
    await updateActiveProject((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
      activeClipId: clipId,
    }));
    navigate('editor');
  };

  return (
    <StudioLayout
      title="Generated Clips"
      subtitle={`${activeProject.title} · ${activeProject.clips.length} clips`}
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAddBlankClip}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Clip</span>
          </button>
          {activeProject.clips.length > 0 && (
            <button
              type="button"
              onClick={() => navigate('export')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Export Center</span>
            </button>
          )}
        </div>
      }
    >
      {activeProject.clips.length === 0 ? (
        <div className="cf-surface rounded-2xl p-8 text-center space-y-3 max-w-xl mx-auto">
          <Film className="w-9 h-9 text-[#929BAD] mx-auto" aria-hidden="true" />
          <h2 className="font-display font-bold text-lg">No clips generated yet</h2>
          <p className="text-sm text-[#525D73] dark:text-[#929BAD]">
            Run local AI analysis on your video or create a manual clip to start editing.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('analysis')}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5]"
            >
              Go to AI Analysis
            </button>
            <button
              type="button"
              onClick={handleAddBlankClip}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-black/5 dark:bg-white/[0.06]"
            >
              Create Manual Clip
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {activeProject.clips.map((clip) => {
            const clipDuration = Math.max(0, clip.endTime - clip.startTime);
            const targetRes = activeProject.exportConfig.resolution === '720p' ? '720×1280' : '1080×1920';

            return (
              <div key={clip.id} className="cf-surface rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-video bg-[#090B10] relative flex items-center justify-center">
                  {clip.thumbnailDataUrl ? (
                    <img
                      src={clip.thumbnailDataUrl}
                      alt={clip.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Film className="w-8 h-8 text-[#929BAD]" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewClip(clip)}
                    aria-label={`Preview ${clip.title}`}
                    className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center"
                  >
                    <span className="p-3 rounded-full bg-[#7965FF] text-white">
                      <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                    </span>
                  </button>
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    {editingId === clip.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          aria-label="Clip title"
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-md text-sm bg-black/5 dark:bg-[#090B10] border border-white/15"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename(clip.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleRename(clip.id)}
                          aria-label="Save clip title"
                          className="p-1.5 text-[#24D6A5]"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="p-1.5 text-[#929BAD]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display font-semibold text-base leading-snug line-clamp-2">
                          {clip.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(clip.id);
                            setDraftTitle(clip.title);
                          }}
                          aria-label={`Rename ${clip.title}`}
                          className="p-1 text-[#929BAD] hover:text-[#F5F7FF] shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Clip metadata */}
                    <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums">
                      {formatTimecode(clipDuration)} ({formatTimecode(clip.startTime)}–{formatTimecode(clip.endTime)}) · {targetRes}
                    </p>
                    <p className="text-xs text-[#525D73] dark:text-[#929BAD] truncate">
                      {activeProject.videoMeta?.fileName || 'Source'} ·{' '}
                      {clip.cues.length > 0 ? `${clip.cues.length} caption cues` : 'No speech captions'} ·{' '}
                      {clip.exportStatus === 'exported' ? 'Exported' : 'Ready to edit'}
                    </p>
                    {clip.analysisMeta.reasons.length > 0 && (
                      <p className="text-xs text-[#24D6A5] truncate">
                        {clip.analysisMeta.reasons.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-black/10 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewClip(clip)}
                        aria-label={`Preview ${clip.title}`}
                        className="p-2 rounded-lg text-xs hover:bg-black/5 dark:hover:bg-white/[0.06]"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(clip)}
                        aria-label={`Duplicate ${clip.title}`}
                        className="p-2 rounded-lg text-xs hover:bg-black/5 dark:hover:bg-white/[0.06]"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(clip.id)}
                        aria-label={`Delete ${clip.title}`}
                        className="p-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenExport(clip.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12]"
                      >
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditor(clip.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5]"
                      >
                        <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Preview Modal */}
      {previewClip && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewClip.title}`}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="cf-surface rounded-2xl max-w-2xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base truncate">{previewClip.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewClip(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg text-[#929BAD] hover:text-[#F5F7FF]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {sourceUrl ? (
              <video
                src={`${sourceUrl}#t=${previewClip.startTime},${previewClip.endTime}`}
                controls
                autoPlay
                playsInline
                className="w-full rounded-xl bg-black max-h-[60vh]"
              />
            ) : (
              <p className="text-sm text-[#929BAD] py-8 text-center">
                Re-attach the source video file to preview playback.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const id = previewClip.id;
                  setPreviewClip(null);
                  handleOpenEditor(id);
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white"
              >
                Open in Clip Editor
              </button>
            </div>
          </div>
        </div>
      )}
    </StudioLayout>
  );
}
