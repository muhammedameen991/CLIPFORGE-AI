import { useRef, useState } from 'react';
import {
  Download,
  Archive,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { ReattachVideoPrompt } from '../components/ReattachVideoPrompt';
import { useStudio } from '../context/StudioContext';
import {
  packageOutputsAsZip,
  renderClip,
  triggerBlobDownload,
  type RenderedClipOutput,
} from '../engine/render-engine';
import { cuesToSrt, cuesToVtt, sliceCuesForClip } from '../engine/subtitle-engine';
import { formatBytes, formatTimecode, sanitizeFilename } from '../utils/format';
import type { AspectRatio, ExportConfig, ExportFormat, RenderQuality, ResolutionPreset } from '../types';

export function ExportPage() {
  const {
    activeProject,
    sourceFile,
    sourceUrl,
    settings,
    updateActiveProject,
    navigate,
    addToast,
  } = useStudio();

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [renderedOutputs, setRenderedOutputs] = useState<Record<string, RenderedClipOutput>>({});

  const abortRef = useRef<AbortController | null>(null);

  if (!activeProject || !activeProject.videoMeta || !sourceFile || !sourceUrl) {
    return (
      <StudioLayout title="Export Center">
        <ReattachVideoPrompt />
      </StudioLayout>
    );
  }

  const videoMeta = activeProject.videoMeta;
  const exportConfig = activeProject.exportConfig;
  const clips = activeProject.clips;

  const updateExportConfig = (partial: Partial<ExportConfig>) => {
    updateActiveProject((prev) => ({
      ...prev,
      exportConfig: { ...prev.exportConfig, ...partial },
    }));
  };

  const isSelected = (clipId: string) => selectedIds[clipId] ?? true;

  const renderSingleClip = async (clipId: string, autoDownload = true) => {
    const clip = clips.find((c) => c.id === clipId);
    if (!clip) return;

    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setRenderingId(clip.id);
    setProgress(2);
    setStatusMessage(`Preparing ${clip.title}…`);

    try {
      const output = await renderClip({
        clip,
        sourceFile,
        sourceUrl,
        videoMeta,
        exportConfig,
        lowMemoryMode: settings.lowMemoryMode,
        signal: controller.signal,
        onProgress: (p) => {
          setProgress(p.percent);
          setStatusMessage(p.message);
        },
      });

      setRenderedOutputs((prev) => ({ ...prev, [clip.id]: output }));
      await updateActiveProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === clip.id
            ? {
                ...c,
                exportStatus: 'exported',
                lastExportedAt: Date.now(),
                lastExportedFormat: exportConfig.format,
              }
            : c
        ),
      }));

      if (autoDownload) {
        triggerBlobDownload(output.videoBlob, output.filename);
        const stem = output.filename.replace(/\.[^.]+$/, '');
        if (output.srtText) {
          triggerBlobDownload(new Blob([output.srtText], { type: 'text/plain;charset=utf-8' }), `${stem}.srt`);
        }
        if (output.vttText) {
          triggerBlobDownload(new Blob([output.vttText], { type: 'text/vtt;charset=utf-8' }), `${stem}.vtt`);
        }
      }

      addToast({
        type: 'success',
        title: `Rendered ${output.filename}`,
        message: `${formatBytes(output.videoBlob.size)} via ${output.engineUsed}`,
      });
      return output;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Export cancelled.');
      } else {
        const msg = err instanceof Error ? err.message : 'Rendering failed.';
        setError(msg);
      }
      return undefined;
    } finally {
      setRenderingId(null);
      abortRef.current = null;
    }
  };

  const handleBatchZipExport = async (onlySelected: boolean) => {
    const targets = clips.filter((c) => (onlySelected ? isSelected(c.id) : true));
    if (targets.length === 0) return;

    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const batchOutputs: RenderedClipOutput[] = [];

    try {
      for (let i = 0; i < targets.length; i++) {
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        const clip = targets[i];
        setRenderingId(clip.id);

        const out = await renderClip({
          clip,
          sourceFile,
          sourceUrl,
          videoMeta,
          exportConfig,
          lowMemoryMode: settings.lowMemoryMode,
          signal: controller.signal,
          onProgress: (p) => {
            setProgress(p.percent);
            setStatusMessage(`[${i + 1}/${targets.length}] ${p.message}`);
          },
        });
        batchOutputs.push(out);
        setRenderedOutputs((prev) => ({ ...prev, [clip.id]: out }));
      }

      setStatusMessage('Packaging ZIP archive locally…');
      await packageOutputsAsZip(
        batchOutputs,
        `${exportConfig.filenamePrefix}_${activeProject.title}`,
        (pct) => setProgress(pct)
      );
      addToast({
        type: 'success',
        title: `ZIP downloaded (${batchOutputs.length} clips)`,
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : 'Batch ZIP export failed.');
      }
    } finally {
      setRenderingId(null);
      abortRef.current = null;
    }
  };

  return (
    <StudioLayout
      title="Export Center"
      subtitle="Render MP4 or WebM clips locally with optional burned subtitles, SRT/VTT files, and ZIP packaging"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Export Settings */}
        <div className="lg:col-span-4 space-y-4">
          <div className="cf-surface rounded-2xl p-5 space-y-4">
            <h2 className="font-display font-semibold text-base">Output Configuration</h2>

            <div className="space-y-1.5">
              <label htmlFor="exp-aspect" className="block text-xs text-[#929BAD]">
                Aspect Ratio
              </label>
              <select
                id="exp-aspect"
                value={exportConfig.aspectRatio}
                onChange={(e) => updateExportConfig({ aspectRatio: e.target.value as AspectRatio })}
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-white/10"
              >
                <option value="9:16">9:16 (Shorts / Reels / TikTok)</option>
                <option value="1:1">1:1 (Square)</option>
                <option value="16:9">16:9 (Landscape)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="exp-res" className="block text-xs text-[#929BAD]">
                Resolution
              </label>
              <select
                id="exp-res"
                value={exportConfig.resolution}
                onChange={(e) => updateExportConfig({ resolution: e.target.value as ResolutionPreset })}
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-white/10"
              >
                <option value="1080p">1080p (1080×1920)</option>
                <option value="720p">720p (720×1280)</option>
                <option value="original">Original Height</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="exp-format" className="block text-xs text-[#929BAD]">
                  Format
                </label>
                <select
                  id="exp-format"
                  value={exportConfig.format}
                  onChange={(e) => updateExportConfig({ format: e.target.value as ExportFormat })}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-white/10"
                >
                  <option value="mp4">MP4 (H.264)</option>
                  <option value="webm">WebM</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="exp-quality" className="block text-xs text-[#929BAD]">
                  Quality
                </label>
                <select
                  id="exp-quality"
                  value={exportConfig.quality}
                  onChange={(e) => updateExportConfig({ quality: e.target.value as RenderQuality })}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-white/10"
                >
                  <option value="draft">Draft (Fast)</option>
                  <option value="standard">Standard</option>
                  <option value="high">High Quality</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="exp-prefix" className="block text-xs text-[#929BAD]">
                Filename Prefix
              </label>
              <input
                id="exp-prefix"
                type="text"
                value={exportConfig.filenamePrefix}
                onChange={(e) => updateExportConfig({ filenamePrefix: e.target.value })}
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-white/10"
              />
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportConfig.burnSubtitles}
                  onChange={(e) => updateExportConfig({ burnSubtitles: e.target.checked })}
                  className="rounded accent-[#7965FF]"
                />
                <span>Burn subtitles into video</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportConfig.exportSrt}
                  onChange={(e) => updateExportConfig({ exportSrt: e.target.checked })}
                  className="rounded accent-[#7965FF]"
                />
                <span>Export separate SRT subtitle file</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportConfig.exportVtt}
                  onChange={(e) => updateExportConfig({ exportVtt: e.target.checked })}
                  className="rounded accent-[#7965FF]"
                />
                <span>Export separate VTT subtitle file</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportConfig.includeAudio}
                  onChange={(e) => updateExportConfig({ includeAudio: e.target.checked })}
                  className="rounded accent-[#7965FF]"
                />
                <span>Include audio track</span>
              </label>
            </div>
          </div>
        </div>

        {/* Clip Export Queue */}
        <div className="lg:col-span-8 space-y-4">
          {renderingId && (
            <div className="cf-surface rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F5F7FF]">{statusMessage}</span>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-[#24D6A5]">{progress}%</span>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Cancel
                  </button>
                </div>
              </div>
              <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#7965FF] transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl p-4 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="cf-surface rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display font-semibold text-base">
                Clips Ready for Export ({clips.length})
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBatchZipExport(true)}
                  disabled={Boolean(renderingId) || clips.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] disabled:opacity-40"
                >
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export Selected (ZIP)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchZipExport(false)}
                  disabled={Boolean(renderingId) || clips.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#24D6A5] text-[#090B10] hover:opacity-90 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download All Clips (ZIP)</span>
                </button>
              </div>
            </div>

            {clips.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-[#929BAD]">No clips available to export yet.</p>
                <button
                  type="button"
                  onClick={() => navigate('analysis')}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white"
                >
                  Analyze Video First
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {clips.map((clip) => {
                  const out = renderedOutputs[clip.id];
                  const dur = Math.max(0, clip.endTime - clip.startTime);

                  return (
                    <div
                      key={clip.id}
                      className="rounded-xl p-4 bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected(clip.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) => ({ ...prev, [clip.id]: e.target.checked }))
                          }
                          aria-label={`Select ${clip.title} for export`}
                          className="mt-1 rounded accent-[#7965FF]"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{clip.title}</p>
                          <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums mt-0.5">
                            {formatTimecode(dur)} · {clip.crop.mode} · {clip.cues.length} captions
                          </p>
                          {out && (
                            <p className="text-xs text-[#24D6A5] mt-1 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                Rendered {out.filename} ({formatBytes(out.videoBlob.size)})
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {clip.cues.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const rel = sliceCuesForClip(clip.cues, clip.startTime, clip.endTime, true);
                              const srt = cuesToSrt(rel, clip.subtitleStyle.maxCharsPerLine);
                              triggerBlobDownload(
                                new Blob([srt], { type: 'text/plain;charset=utf-8' }),
                                `${sanitizeFilename(clip.title)}.srt`
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12]"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>SRT</span>
                          </button>
                        )}
                        {clip.cues.length > 0 && exportConfig.exportVtt && (
                          <button
                            type="button"
                            onClick={() => {
                              const rel = sliceCuesForClip(clip.cues, clip.startTime, clip.endTime, true);
                              const vtt = cuesToVtt(rel, clip.subtitleStyle.maxCharsPerLine);
                              triggerBlobDownload(
                                new Blob([vtt], { type: 'text/vtt;charset=utf-8' }),
                                `${sanitizeFilename(clip.title)}.vtt`
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12]"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>VTT</span>
                          </button>
                        )}

                        {out ? (
                          <button
                            type="button"
                            onClick={() => triggerBlobDownload(out.videoBlob, out.filename)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#24D6A5] text-[#090B10]"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Download Again</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => renderSingleClip(clip.id, true)}
                          disabled={Boolean(renderingId)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-40"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{out ? 'Re-render' : 'Render & Download'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </StudioLayout>
  );
}
