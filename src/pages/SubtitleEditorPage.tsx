import { useState } from 'react';
import {
  Download,
  Plus,
  Trash2,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';
import {
  cuesToSrt,
  cuesToVtt,
  getSubtitleTemplate,
  sliceCuesForClip,
  SUBTITLE_TEMPLATES,
} from '../engine/subtitle-engine';
import {
  getWhisperModel,
  isLanguageSupportedByModel,
  runLocalTranscription,
  TRANSCRIPTION_LANGUAGES,
} from '../engine/transcription';
import { extractAudioNatively } from '../engine/audio-analyzer';
import { extractAudio16kWavWithFFmpeg } from '../engine/ffmpeg-engine';
import { triggerBlobDownload } from '../engine/render-engine';
import { formatTimecode, generateId, sanitizeFilename } from '../utils/format';
import type { SubtitleStyle, SubtitleTemplateId, TranscriptCue } from '../types';

export function SubtitleEditorPage() {
  const {
    activeProject,
    sourceFile,
    settings,
    modelStatuses,
    updateActiveProject,
    navigate,
    addToast,
  } = useStudio();

  const [language, setLanguage] = useState(activeProject?.transcriptLanguage || 'auto');
  const [rerunning, setRerunning] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!activeProject) {
    return (
      <StudioLayout title="Subtitle Editor">
        <div className="cf-surface rounded-xl p-8 text-center space-y-3">
          <p className="text-sm text-[#929BAD]">Select or create a project to edit subtitles.</p>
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

  const activeClip =
    activeProject.clips.find((c) => c.id === activeProject.activeClipId) ??
    activeProject.clips[0] ??
    null;

  const style: SubtitleStyle =
    activeClip?.subtitleStyle ?? getSubtitleTemplate(settings.defaultSubtitleTemplate);

  const cues: TranscriptCue[] = activeClip ? activeClip.cues : activeProject.transcript;

  const updateCues = (nextCues: TranscriptCue[]) => {
    if (activeClip) {
      updateActiveProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) => (c.id === activeClip.id ? { ...c, cues: nextCues } : c)),
      }));
    } else {
      updateActiveProject((prev) => ({
        ...prev,
        transcript: nextCues,
      }));
    }
  };

  const updateStyle = (partial: Partial<SubtitleStyle>) => {
    if (!activeClip) return;
    const merged: SubtitleStyle = { ...style, ...partial };
    updateActiveProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === activeClip.id ? { ...c, subtitleStyle: merged } : c
      ),
    }));
  };

  const applyTemplateToAllClips = (templateId: SubtitleTemplateId) => {
    const preset = SUBTITLE_TEMPLATES.find((t) => t.id === templateId);
    const tpl = getSubtitleTemplate(templateId);
    updateActiveProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => ({ ...c, subtitleStyle: { ...tpl } })),
    }));
    addToast({ type: 'success', title: `Applied "${preset?.name ?? 'Subtitle'}" template` });
  };

  const handleRerunTranscription = async () => {
    setError(null);
    if (!sourceFile || !activeProject.videoMeta) {
      setError('Attach the source video file first to re-run speech recognition.');
      return;
    }

    const model = getWhisperModel(settings.selectedWhisperModel);
    if (!modelStatuses[model.id]?.downloaded) {
      setError(`Model "${model.name}" is not downloaded. Download it in Settings or AI Analysis.`);
      return;
    }
    if (!isLanguageSupportedByModel(language, model)) {
      setError(`${model.name} only supports English. Choose a Multilingual model in Settings.`);
      return;
    }

    setRerunning(true);
    try {
      setStatusText('Extracting audio…');
      let samples16k: Float32Array;
      try {
        const res = await extractAudioNatively(sourceFile);
        samples16k = res.samples16k;
      } catch {
        samples16k = await extractAudio16kWavWithFFmpeg(sourceFile);
      }

      const nextTranscript = await runLocalTranscription({
        samples16k,
        duration: activeProject.videoMeta.duration,
        model,
        language,
        onProgress: (_, txt) => setStatusText(txt),
      });

      await updateActiveProject((prev) => ({
        ...prev,
        transcript: nextTranscript,
        transcriptLanguage: language,
        clips: prev.clips.map((c) => ({
          ...c,
          cues: sliceCuesForClip(nextTranscript, c.startTime, c.endTime, false),
        })),
      }));
      addToast({
        type: 'success',
        title: 'Transcription updated',
        message: `${nextTranscript.length} caption cues generated.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setRerunning(false);
      setStatusText('');
    }
  };

  const handleAddCue = () => {
    const start = activeClip ? activeClip.startTime : 0;
    const end = activeClip ? Math.min(activeClip.endTime, start + 3) : 3;
    const lastEnd = cues.length > 0 ? cues[cues.length - 1].end : start;
    const nextStart = activeClip ? Math.min(activeClip.endTime - 1, lastEnd) : lastEnd;
    const nextEnd = activeClip ? Math.min(activeClip.endTime, nextStart + 2.5) : nextStart + 2.5;
    updateCues([
      ...cues,
      {
        id: generateId('cue'),
        start: Number(nextStart.toFixed(2)),
        end: Number(Math.max(nextStart + 0.5, nextEnd).toFixed(2)),
        text: 'New caption text',
      },
    ]);
  };

  const handleDownloadSrt = () => {
    const exportCues = activeClip
      ? sliceCuesForClip(cues, activeClip.startTime, activeClip.endTime, true)
      : cues;
    const content = cuesToSrt(exportCues, style.maxCharsPerLine);
    const name = sanitizeFilename(activeClip?.title || activeProject.title) + '.srt';
    triggerBlobDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), name);
  };

  const handleDownloadVtt = () => {
    const exportCues = activeClip
      ? sliceCuesForClip(cues, activeClip.startTime, activeClip.endTime, true)
      : cues;
    const content = cuesToVtt(exportCues, style.maxCharsPerLine);
    const name = sanitizeFilename(activeClip?.title || activeProject.title) + '.vtt';
    triggerBlobDownload(new Blob([content], { type: 'text/vtt;charset=utf-8' }), name);
  };

  return (
    <StudioLayout
      title="Subtitle Editor"
      subtitle={
        activeClip
          ? `Editing captions for "${activeClip.title}"`
          : `Project transcript (${cues.length} segments)`
      }
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSrt}
            disabled={cues.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>SRT</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadVtt}
            disabled={cues.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>VTT</span>
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Transcript & Cues */}
        <div className="lg:col-span-7 space-y-4">
          <div className="cf-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="sub-lang" className="text-xs font-medium text-[#929BAD]">
                Language
              </label>
              <select
                id="sub-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg text-xs bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                {TRANSCRIPTION_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddCue}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Cue
              </button>
              <button
                type="button"
                onClick={handleRerunTranscription}
                disabled={rerunning}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7965FF] text-white disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rerunning ? 'animate-spin' : ''}`} />
                <span>{rerunning ? 'Transcribing…' : 'Re-run Transcription'}</span>
              </button>
            </div>
          </div>

          {statusText && <p className="text-xs text-[#24D6A5]">{statusText}</p>}

          {error && (
            <div className="rounded-xl p-3.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="cf-surface rounded-2xl p-4 space-y-3">
            <h2 className="font-display font-semibold text-sm">
              Caption Cues ({cues.length})
            </h2>

            {cues.length === 0 ? (
              <p className="text-sm text-[#525D73] dark:text-[#929BAD] py-6 text-center">
                No caption cues yet. Run local transcription or click "Add Cue" to author captions manually.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                {cues.map((cue, idx) => (
                  <div
                    key={cue.id}
                    className="p-3 rounded-xl bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.06] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                        <span className="text-[#929BAD]">#{idx + 1}</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          aria-label={`Cue ${idx + 1} start`}
                          value={cue.start}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value));
                            updateCues(
                              cues.map((c) => (c.id === cue.id ? { ...c, start: val } : c))
                            );
                          }}
                          className="w-20 px-2 py-1 rounded bg-white/5 border border-white/10"
                        />
                        <span>→</span>
                        <input
                          type="number"
                          step={0.1}
                          min={cue.start + 0.1}
                          aria-label={`Cue ${idx + 1} end`}
                          value={cue.end}
                          onChange={(e) => {
                            const val = Math.max(cue.start + 0.1, Number(e.target.value));
                            updateCues(
                              cues.map((c) => (c.id === cue.id ? { ...c, end: val } : c))
                            );
                          }}
                          className="w-20 px-2 py-1 rounded bg-white/5 border border-white/10"
                        />
                        <span className="text-[#525D73] dark:text-[#929BAD]">
                          ({formatTimecode(cue.start, true)})
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => updateCues(cues.filter((c) => c.id !== cue.id))}
                        aria-label={`Delete cue ${idx + 1}`}
                        className="p-1 text-rose-400 hover:bg-rose-500/10 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      aria-label={`Cue ${idx + 1} text`}
                      value={cue.text}
                      onChange={(e) => {
                        const text = e.target.value;
                        updateCues(
                          cues.map((c) =>
                            c.id === cue.id ? { ...c, text, words: undefined } : c
                          )
                        );
                      }}
                      className="w-full px-3 py-1.5 rounded-lg text-sm bg-transparent border border-black/10 dark:border-white/[0.08] focus:outline-none focus:border-[#7965FF]"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: 8 Templates & Custom Style Controls */}
        <div className="lg:col-span-5 space-y-5">
          {/* Live Caption Style Preview Box */}
          <div className="cf-surface rounded-2xl p-4 space-y-3">
            <h2 className="font-display font-semibold text-sm">Style Preview</h2>
            <div className="h-28 rounded-xl bg-[#090B10] border border-white/[0.08] flex items-center justify-center p-4 overflow-hidden">
              <div
                style={{
                  fontFamily: style.fontFamily,
                  fontWeight: Number(style.fontWeight),
                  color: style.textColor,
                  backgroundColor:
                    style.backgroundOpacity > 0
                      ? style.backgroundColor
                      : 'transparent',
                  opacity: style.backgroundOpacity > 0 ? 1 : undefined,
                  textShadow:
                    style.outlineWidth > 0
                      ? `0 0 ${style.outlineWidth}px ${style.outlineColor}`
                      : undefined,
                }}
                className="px-3 py-1.5 rounded-lg text-center text-lg leading-snug"
              >
                {style.uppercase ? 'WORD HIGHLIGHT ' : 'Word highlight '}
                <span style={{ color: style.wordHighlight ? style.highlightColor : style.textColor }}>
                  {style.uppercase ? 'PREVIEW' : 'preview'}
                </span>
              </div>
            </div>
          </div>

          {/* 8 Subtitle Templates */}
          <div className="cf-surface rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm">Subtitle Templates</h2>
              <button
                type="button"
                onClick={() => applyTemplateToAllClips(style.templateId)}
                className="text-xs text-[#24D6A5] hover:underline"
              >
                Apply to All Clips
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {SUBTITLE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() =>
                    updateStyle({
                      ...tpl.style,
                      positionY: style.positionY,
                    })
                  }
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    style.templateId === tpl.id
                      ? 'border-[#7965FF] bg-[#7965FF]/15'
                      : 'border-black/10 dark:border-white/[0.08] hover:bg-black/5 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <p className="text-xs font-semibold truncate">{tpl.name}</p>
                  <p className="text-[11px] text-[#525D73] dark:text-[#929BAD] truncate mt-0.5">
                    {tpl.style.wordHighlight ? 'Word highlight' : 'Sentence cue'}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Style Controls */}
          <div className="cf-surface rounded-2xl p-4 space-y-3.5">
            <h2 className="font-display font-semibold text-sm">Custom Styling</h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label htmlFor="style-font" className="block text-[#929BAD]">
                  Font Family
                </label>
                <select
                  id="style-font"
                  value={style.fontFamily}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', fontFamily: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-[#090B10] border border-white/10"
                >
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Manrope">Manrope</option>
                  <option value="JetBrains Mono">JetBrains Mono</option>
                  <option value="system-ui">System Sans</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="style-weight" className="block text-[#929BAD]">
                  Font Weight
                </label>
                <select
                  id="style-weight"
                  value={style.fontWeight}
                  onChange={(e) =>
                    updateStyle({
                      templateId: 'custom',
                      fontWeight: e.target.value as SubtitleStyle['fontWeight'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-[#090B10] border border-white/10"
                >
                  <option value="500">Medium (500)</option>
                  <option value="600">SemiBold (600)</option>
                  <option value="700">Bold (700)</option>
                  <option value="800">ExtraBold (800)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="style-size" className="block text-[#929BAD]">
                  Size ({style.fontSize}px)
                </label>
                <input
                  id="style-size"
                  type="range"
                  min={32}
                  max={84}
                  value={style.fontSize}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', fontSize: Number(e.target.value) })
                  }
                  className="w-full accent-[#7965FF]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-chars" className="block text-[#929BAD]">
                  Max Chars / Line ({style.maxCharsPerLine})
                </label>
                <input
                  id="style-chars"
                  type="range"
                  min={14}
                  max={44}
                  value={style.maxCharsPerLine}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', maxCharsPerLine: Number(e.target.value) })
                  }
                  className="w-full accent-[#7965FF]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-color" className="block text-[#929BAD]">
                  Caption Color
                </label>
                <input
                  id="style-color"
                  type="color"
                  value={style.textColor}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', textColor: e.target.value })
                  }
                  className="w-full h-8 rounded bg-transparent cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-highlight-color" className="block text-[#929BAD]">
                  Highlight Color
                </label>
                <input
                  id="style-highlight-color"
                  type="color"
                  value={style.highlightColor}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', highlightColor: e.target.value })
                  }
                  className="w-full h-8 rounded bg-transparent cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-bg-color" className="block text-[#929BAD]">
                  Background Color
                </label>
                <input
                  id="style-bg-color"
                  type="color"
                  value={style.backgroundColor}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', backgroundColor: e.target.value })
                  }
                  className="w-full h-8 rounded bg-transparent cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-outline-color" className="block text-[#929BAD]">
                  Outline Color
                </label>
                <input
                  id="style-outline-color"
                  type="color"
                  value={style.outlineColor}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', outlineColor: e.target.value })
                  }
                  className="w-full h-8 rounded bg-transparent cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-bg-opacity" className="block text-[#929BAD]">
                  Backdrop Opacity ({Math.round(style.backgroundOpacity * 100)}%)
                </label>
                <input
                  id="style-bg-opacity"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={style.backgroundOpacity}
                  onChange={(e) =>
                    updateStyle({
                      templateId: 'custom',
                      backgroundOpacity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#7965FF]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-outline" className="block text-[#929BAD]">
                  Outline Width ({style.outlineWidth}px)
                </label>
                <input
                  id="style-outline"
                  type="range"
                  min={0}
                  max={12}
                  value={style.outlineWidth}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', outlineWidth: Number(e.target.value) })
                  }
                  className="w-full accent-[#7965FF]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-pos-y" className="block text-[#929BAD]">
                  Vertical Position ({Math.round(style.positionY * 100)}%)
                </label>
                <input
                  id="style-pos-y"
                  type="range"
                  min={0.18}
                  max={0.86}
                  step={0.02}
                  value={style.positionY}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', positionY: Number(e.target.value) })
                  }
                  className="w-full accent-[#24D6A5]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="style-shadow" className="block text-[#929BAD]">
                  Shadow Blur ({style.shadowBlur}px)
                </label>
                <input
                  id="style-shadow"
                  type="range"
                  min={0}
                  max={20}
                  value={style.shadowBlur}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', shadowBlur: Number(e.target.value) })
                  }
                  className="w-full accent-[#7965FF]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={style.wordHighlight}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', wordHighlight: e.target.checked })
                  }
                  className="rounded accent-[#7965FF]"
                />
                <span>Word-level highlight</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={style.uppercase}
                  onChange={(e) =>
                    updateStyle({ templateId: 'custom', uppercase: e.target.checked })
                  }
                  className="rounded accent-[#7965FF]"
                />
                <span>Uppercase</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </StudioLayout>
  );
}
