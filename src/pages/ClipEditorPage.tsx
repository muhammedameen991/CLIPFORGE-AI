import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Undo2,
  Redo2,
  RotateCcw,
  Download,
  ScanFace,
  ZoomIn,
  ZoomOut,
  Save,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { ReattachVideoPrompt } from '../components/ReattachVideoPrompt';
import { useStudio } from '../context/StudioContext';
import { renderVideoFrameWithCrop } from '../engine/crop-engine';
import {
  getSubtitleTemplate,
  renderSubtitleOverlay,
  sliceCuesForClip,
  SUBTITLE_TEMPLATES,
} from '../engine/subtitle-engine';
import { trackFacesInVideo } from '../engine/face-tracker';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryStack,
} from '../utils/history-stack';
import { clamp, formatTimecode } from '../utils/format';
import type { CropMode, GeneratedClip, SubtitleTemplateId } from '../types';

export function ClipEditorPage() {
  const {
    activeProject,
    sourceUrl,
    settings,
    updateActiveProject,
    navigate,
    addToast,
  } = useStudio();

  const activeClip =
    activeProject?.clips.find((c) => c.id === activeProject.activeClipId) ??
    activeProject?.clips[0] ??
    null;

  const [history, setHistory] = useState<HistoryStack<GeneratedClip | null>>(() =>
    createHistory(activeClip)
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(activeClip?.startTime ?? 0);
  const [volume, setVolume] = useState(activeClip?.audioVolume ?? 1);
  const [muted, setMuted] = useState((activeClip?.audioVolume ?? 1) === 0);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [scanningFaces, setScanningFaces] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingCropRef = useRef(false);
  const initialClipSnapshotRef = useRef<GeneratedClip | null>(activeClip);

  // Sync when switching active clip
  useEffect(() => {
    if (activeClip && activeClip.id !== history.present?.id) {
      setHistory(createHistory(activeClip));
      initialClipSnapshotRef.current = activeClip;
      setCurrentTime(activeClip.startTime);
      const nextVol = activeClip.audioVolume ?? 1;
      setVolume(nextVol);
      setMuted(nextVol === 0);
      if (videoRef.current) {
        videoRef.current.volume = clamp(nextVol, 0, 1);
        videoRef.current.muted = nextVol === 0;
      }
      setIsPlaying(false);
    }
  }, [activeClip, history.present?.id]);

  const clip = history.present;
  const videoMeta = activeProject?.videoMeta;

  const commitClipEdit = (updater: (c: GeneratedClip) => GeneratedClip, persist = true) => {
    if (!clip) return;
    const next = updater(clip);
    setHistory((prev) => pushHistory(prev, next));
    if (persist) {
      updateActiveProject((proj) => ({
        ...proj,
        clips: proj.clips.map((c) => (c.id === next.id ? next : c)),
      }));
    }
  };

  const handleUndo = () => {
    const nextStack = undoHistory(history);
    setHistory(nextStack);
    if (nextStack.present) {
      const restored = nextStack.present;
      updateActiveProject((proj) => ({
        ...proj,
        clips: proj.clips.map((c) => (c.id === restored.id ? restored : c)),
      }));
    }
  };

  const handleRedo = () => {
    const nextStack = redoHistory(history);
    setHistory(nextStack);
    if (nextStack.present) {
      const restored = nextStack.present;
      updateActiveProject((proj) => ({
        ...proj,
        clips: proj.clips.map((c) => (c.id === restored.id ? restored : c)),
      }));
    }
  };

  const handleReset = () => {
    if (!initialClipSnapshotRef.current) return;
    const orig = initialClipSnapshotRef.current;
    setHistory(createHistory(orig));
    updateActiveProject((proj) => ({
      ...proj,
      clips: proj.clips.map((c) => (c.id === orig.id ? orig : c)),
    }));
    addToast({ type: 'info', title: 'Clip edits reset' });
  };

  // Render preview canvas whenever video plays, seeks, or clip settings change
  useEffect(() => {
    const video = videoRef.current;
    const canvas = previewCanvasRef.current;
    if (!video || !canvas || !clip || !activeProject) return;

    const aspect = activeProject.exportConfig.aspectRatio;
    const previewScale = settings.lowMemoryMode ? 0.45 : 0.65;
    if (aspect === '9:16') {
      canvas.width = Math.round(540 * previewScale);
      canvas.height = Math.round(960 * previewScale);
    } else if (aspect === '1:1') {
      canvas.width = Math.round(640 * previewScale);
      canvas.height = Math.round(640 * previewScale);
    } else {
      canvas.width = Math.round(960 * previewScale);
      canvas.height = Math.round(540 * previewScale);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const drawFrame = () => {
      if (video.readyState >= 2) {
        const t = video.currentTime;
        renderVideoFrameWithCrop(
          ctx,
          video,
          video.videoWidth || videoMeta?.width || 1280,
          video.videoHeight || videoMeta?.height || 720,
          canvas.width,
          canvas.height,
          aspect,
          clip.crop,
          t
        );
        if (activeProject.exportConfig.burnSubtitles && clip.cues.length > 0) {
          renderSubtitleOverlay(
            ctx,
            clip.cues,
            clip.subtitleStyle,
            t,
            canvas.width,
            canvas.height
          );
        }
      }
      if (!video.paused && !video.ended) {
        if (video.currentTime >= clip.endTime) {
          video.currentTime = clip.startTime;
        }
        setCurrentTime(video.currentTime);
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    const onSeeked = () => drawFrame();
    const onLoadedData = () => drawFrame();
    const onPlay = () => {
      setIsPlaying(true);
      rafId = requestAnimationFrame(drawFrame);
    };
    const onPause = () => {
      setIsPlaying(false);
      cancelAnimationFrame(rafId);
      drawFrame();
    };

    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadeddata', onLoadedData);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);

    return () => {
      cancelAnimationFrame(rafId);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
    };
  }, [activeProject, clip, settings.lowMemoryMode, videoMeta?.height, videoMeta?.width]);

  if (!activeProject || !videoMeta || !sourceUrl) {
    return (
      <StudioLayout title="Clip Editor">
        <ReattachVideoPrompt />
      </StudioLayout>
    );
  }

  if (!clip) {
    return (
      <StudioLayout title="Clip Editor">
        <div className="cf-surface rounded-xl p-8 text-center space-y-3">
          <p className="text-sm text-[#525D73] dark:text-[#929BAD]">
            No clips exist in this project yet. Generate clips or create one manually first.
          </p>
          <button
            type="button"
            onClick={() => navigate('analysis')}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white"
          >
            Go to AI Analysis
          </button>
        </div>
      </StudioLayout>
    );
  }

  const togglePlay = async () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < clip.startTime || v.currentTime >= clip.endTime) {
        v.currentTime = clip.startTime;
      }
      await v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const seekTo = (t: number) => {
    const clamped = clamp(t, 0, videoMeta.duration);
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    setMuted(val === 0);
    if (videoRef.current) {
      videoRef.current.volume = clamp(val, 0, 1);
      videoRef.current.muted = val === 0;
    }
    commitClipEdit((c) => ({ ...c, audioVolume: val }));
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    const nextVol = nextMuted ? 0 : volume > 0 ? volume : 1;
    setMuted(nextMuted);
    if (!nextMuted && volume === 0) setVolume(1);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      videoRef.current.volume = clamp(nextVol, 0, 1);
    }
    commitClipEdit((c) => ({ ...c, audioVolume: nextMuted ? 0 : nextVol }));
  };

  const handleFullscreen = () => {
    const el = previewContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (clip.crop.mode !== 'manual') return;
    draggingCropRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingCropRef.current || clip.crop.mode !== 'manual') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0.05, 0.95);
    const ny = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0.05, 0.95);
    commitClipEdit((c) => ({
      ...c,
      crop: { ...c.crop, manualX: Number(nx.toFixed(2)), manualY: Number(ny.toFixed(2)) },
    }));
  };

  const handleCanvasPointerUp = () => {
    draggingCropRef.current = false;
  };

  const handleRunFaceScanOnClip = async () => {
    setScanningFaces(true);
    try {
      const res = await trackFacesInVideo(sourceUrl, clip.startTime, clip.endTime, {
        sampleIntervalSec: 0.75,
        maxSamples: 45,
      });
      if (res.keyframes.length === 0) {
        addToast({
          type: 'warning',
          title: 'No face detected in this segment',
          message: res.error || 'Falling back to Center Crop or Manual framing.',
        });
        return;
      }
      commitClipEdit((c) => ({
        ...c,
        crop: { ...c.crop, mode: 'face-focus', faceKeyframes: res.keyframes },
      }));
      addToast({
        type: 'success',
        title: `Tracked ${res.keyframes.length} face keyframes`,
      });
    } finally {
      setScanningFaces(false);
    }
  };

  const handleTrimChange = (nextStart: number, nextEnd: number) => {
    const safeStart = clamp(nextStart, 0, Math.max(0, videoMeta.duration - 2));
    const safeEnd = clamp(nextEnd, safeStart + 2, videoMeta.duration);
    commitClipEdit((c) => ({
      ...c,
      startTime: Number(safeStart.toFixed(2)),
      endTime: Number(safeEnd.toFixed(2)),
      cues: sliceCuesForClip(activeProject.transcript, safeStart, safeEnd, false),
    }));
  };

  const activeCue = clip.cues.find((q) => currentTime >= q.start && currentTime <= q.end) ?? clip.cues[0];
  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);

  return (
    <StudioLayout
      title="Clip Editor"
      subtitle={`${clip.title} · ${formatTimecode(clip.startTime, true)} – ${formatTimecode(clip.endTime, true)}`}
      actions={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo(history)}
            aria-label="Undo edit"
            className="p-2 rounded-lg text-xs bg-black/5 dark:bg-white/[0.06] disabled:opacity-35 hover:bg-black/10 dark:hover:bg-white/[0.12]"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo(history)}
            aria-label="Redo edit"
            className="p-2 rounded-lg text-xs bg-black/5 dark:bg-white/[0.06] disabled:opacity-35 hover:bg-black/10 dark:hover:bg-white/[0.12]"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset changes"
            className="p-2 rounded-lg text-xs bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('export')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export</span>
          </button>
        </div>
      }
    >
      {/* Hidden source video element driving the Canvas compositor */}
      <video
        ref={videoRef}
        src={sourceUrl}
        playsInline
        preload="auto"
        className="hidden"
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left/Center Preview + Timeline */}
        <div className="xl:col-span-8 space-y-5">
          {/* Clip Switcher */}
          {activeProject.clips.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {activeProject.clips.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => updateActiveProject((p) => ({ ...p, activeClipId: c.id }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    c.id === clip.id
                      ? 'bg-[#7965FF] text-white'
                      : 'cf-surface text-[#525D73] dark:text-[#929BAD] hover:text-[#F5F7FF]'
                  }`}
                >
                  Clip {idx + 1}: {c.title.slice(0, 22)}
                </button>
              ))}
            </div>
          )}

          {/* Vertical Video Preview Frame */}
          <div
            ref={previewContainerRef}
            className="cf-surface rounded-2xl p-3.5 flex flex-col items-center gap-3"
          >
            <div className="w-full flex justify-center bg-[#090B10] rounded-xl py-3 px-2">
              <canvas
                ref={previewCanvasRef}
                data-testid="clip-preview-canvas"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className={`max-h-[360px] w-auto rounded-lg border border-white/[0.1] ${
                  clip.crop.mode === 'manual' ? 'cursor-move' : 'cursor-default'
                }`}
              />
            </div>

            {clip.crop.mode === 'manual' && (
              <p className="text-xs text-[#24D6A5]">
                Manual Crop active: drag directly on the preview frame to reposition framing ({Math.round(clip.crop.manualX * 100)}%, {Math.round(clip.crop.manualY * 100)}%).
              </p>
            )}

            {/* Transport & Scrubbing Controls */}
            <div className="w-full space-y-2.5">
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono tabular-nums text-[#929BAD] w-14">
                  {formatTimecode(currentTime, true)}
                </span>
                <input
                  type="range"
                  aria-label="Seek clip timeline"
                  min={clip.startTime}
                  max={clip.endTime}
                  step={0.05}
                  value={clamp(currentTime, clip.startTime, clip.endTime)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  className="flex-1 accent-[#7965FF]"
                />
                <span className="text-xs font-mono tabular-nums text-[#929BAD] w-14 text-right">
                  {formatTimecode(clip.endTime, true)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5]"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                    className="p-2 rounded-lg bg-black/5 dark:bg-white/[0.06]"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="w-20 accent-[#24D6A5]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-[#525D73] dark:text-[#929BAD]">
                    Clip length: {formatTimecode(clipDuration, true)}
                  </span>
                  <button
                    type="button"
                    onClick={handleFullscreen}
                    aria-label="Toggle fullscreen preview"
                    className="p-2 rounded-lg bg-black/5 dark:bg-white/[0.06]"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Timeline & Trim Workspace */}
          <div className="cf-surface rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm">Timeline &amp; Trim</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimelineZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  aria-label="Zoom out timeline"
                  className="p-1.5 rounded-md bg-black/5 dark:bg-white/[0.06]"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono tabular-nums">{timelineZoom}×</span>
                <button
                  type="button"
                  onClick={() => setTimelineZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
                  aria-label="Zoom in timeline"
                  className="p-1.5 rounded-md bg-black/5 dark:bg-white/[0.06]"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto pb-2">
              <div
                style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
                className="space-y-2.5"
              >
                {/* Video Track */}
                <div className="relative h-12 rounded-lg bg-[#090B10] border border-white/[0.08] overflow-hidden">
                  <div
                    className="absolute top-1 bottom-1 rounded-md bg-[#7965FF]/25 border border-[#7965FF] flex items-center justify-between px-2 text-[11px] font-mono tabular-nums text-[#F5F7FF]"
                    style={{
                      left: `${(clip.startTime / Math.max(1, videoMeta.duration)) * 100}%`,
                      width: `${Math.max(
                        2,
                        ((clip.endTime - clip.startTime) / Math.max(1, videoMeta.duration)) * 100
                      )}%`,
                    }}
                  >
                    <span>IN {formatTimecode(clip.startTime)}</span>
                    <span>OUT {formatTimecode(clip.endTime)}</span>
                  </div>

                  {/* Playhead */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#24D6A5] pointer-events-none"
                    style={{
                      left: `${(currentTime / Math.max(1, videoMeta.duration)) * 100}%`,
                    }}
                  />
                </div>

                {/* Subtitle Track */}
                <div className="relative h-9 rounded-lg bg-[#090B10] border border-white/[0.08] overflow-hidden">
                  {clip.cues.map((cue) => (
                    <button
                      key={cue.id}
                      type="button"
                      onClick={() => seekTo(cue.start)}
                      title={cue.text}
                      className="absolute top-1 bottom-1 rounded-sm bg-[#24D6A5]/25 border border-[#24D6A5]/60 px-1 text-[10px] text-[#F5F7FF] truncate text-left"
                      style={{
                        left: `${(cue.start / Math.max(1, videoMeta.duration)) * 100}%`,
                        width: `${Math.max(
                          1.5,
                          ((cue.end - cue.start) / Math.max(1, videoMeta.duration)) * 100
                        )}%`,
                      }}
                    >
                      {cue.text}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Precise Trim Handles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1">
                <label htmlFor="trim-start" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                  Start Time (sec)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="trim-start"
                    type="range"
                    min={0}
                    max={Math.max(0, clip.endTime - 2)}
                    step={0.1}
                    value={clip.startTime}
                    onChange={(e) => handleTrimChange(Number(e.target.value), clip.endTime)}
                    className="flex-1 accent-[#7965FF]"
                  />
                  <input
                    type="number"
                    aria-label="Start time seconds"
                    min={0}
                    max={Math.max(0, clip.endTime - 2)}
                    step={0.5}
                    value={clip.startTime}
                    onChange={(e) => handleTrimChange(Number(e.target.value), clip.endTime)}
                    className="w-20 px-2 py-1 rounded-md text-xs font-mono tabular-nums bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="trim-end" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                  End Time (sec)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="trim-end"
                    type="range"
                    min={Math.min(videoMeta.duration, clip.startTime + 2)}
                    max={videoMeta.duration}
                    step={0.1}
                    value={clip.endTime}
                    onChange={(e) => handleTrimChange(clip.startTime, Number(e.target.value))}
                    className="flex-1 accent-[#7965FF]"
                  />
                  <input
                    type="number"
                    aria-label="End time seconds"
                    min={Math.min(videoMeta.duration, clip.startTime + 2)}
                    max={videoMeta.duration}
                    step={0.5}
                    value={clip.endTime}
                    onChange={(e) => handleTrimChange(clip.startTime, Number(e.target.value))}
                    className="w-20 px-2 py-1 rounded-md text-xs font-mono tabular-nums bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Properties Panel */}
        <div className="xl:col-span-4 space-y-5">
          {/* Framing & Crop Controls */}
          <div className="cf-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base">Framing &amp; Crop</h2>
              <button
                type="button"
                onClick={handleRunFaceScanOnClip}
                disabled={scanningFaces}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#24D6A5]/15 text-[#24D6A5] hover:bg-[#24D6A5]/25 disabled:opacity-50"
              >
                <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{scanningFaces ? 'Scanning…' : 'Detect Faces'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="editor-aspect-ratio" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Canvas Aspect Ratio
              </label>
              <select
                id="editor-aspect-ratio"
                value={activeProject.exportConfig.aspectRatio}
                onChange={(e) =>
                  updateActiveProject((proj) => ({
                    ...proj,
                    exportConfig: {
                      ...proj.exportConfig,
                      aspectRatio: e.target.value as '9:16' | '1:1' | '16:9',
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value="9:16">9:16 Vertical (Shorts / Reels / TikTok)</option>
                <option value="1:1">1:1 Square</option>
                <option value="16:9">16:9 Landscape</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="crop-mode-select" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Crop Mode
              </label>
              <select
                id="crop-mode-select"
                value={clip.crop.mode}
                onChange={(e) =>
                  commitClipEdit((c) => ({
                    ...c,
                    crop: { ...c.crop, mode: e.target.value as CropMode },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value="center">Center Crop</option>
                <option value="face-focus">Face Focus (MediaPipe)</option>
                <option value="manual">Manual Position (Drag Preview)</option>
                <option value="fit-blur">Fit with Blurred Background</option>
                <option value="fit-solid">Fit with Solid Background</option>
                <option value="split">Split Layout (Focus + Full)</option>
              </select>
            </div>

            {clip.crop.mode === 'manual' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="manual-x" className="block text-xs text-[#929BAD]">
                    Horizontal ({Math.round(clip.crop.manualX * 100)}%)
                  </label>
                  <input
                    id="manual-x"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={clip.crop.manualX}
                    onChange={(e) =>
                      commitClipEdit((c) => ({
                        ...c,
                        crop: { ...c.crop, manualX: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-[#7965FF]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="manual-y" className="block text-xs text-[#929BAD]">
                    Vertical ({Math.round(clip.crop.manualY * 100)}%)
                  </label>
                  <input
                    id="manual-y"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={clip.crop.manualY}
                    onChange={(e) =>
                      commitClipEdit((c) => ({
                        ...c,
                        crop: { ...c.crop, manualY: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-[#7965FF]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="crop-zoom" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Crop Zoom ({clip.crop.zoom.toFixed(2)}×)
              </label>
              <input
                id="crop-zoom"
                type="range"
                min={1}
                max={2}
                step={0.05}
                value={clip.crop.zoom}
                onChange={(e) =>
                  commitClipEdit((c) => ({
                    ...c,
                    crop: { ...c.crop, zoom: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#7965FF]"
              />
            </div>
          </div>

          {/* Subtitle Style & Quick Text */}
          <div className="cf-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base">Subtitles</h2>
              <button
                type="button"
                onClick={() => navigate('subtitles')}
                className="text-xs font-medium text-[#7965FF] hover:underline"
              >
                Full Subtitle Editor
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-template" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Caption Template
              </label>
              <select
                id="sub-template"
                value={clip.subtitleStyle.templateId}
                onChange={(e) => {
                  const tpl = getSubtitleTemplate(e.target.value as SubtitleTemplateId);
                  commitClipEdit((c) => ({
                    ...c,
                    subtitleStyle: { ...tpl, positionY: c.subtitleStyle.positionY },
                  }));
                }}
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                {SUBTITLE_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="sub-pos-y" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Vertical Position ({Math.round(clip.subtitleStyle.positionY * 100)}%)
              </label>
              <input
                id="sub-pos-y"
                type="range"
                min={0.18}
                max={0.86}
                step={0.02}
                value={clip.subtitleStyle.positionY}
                onChange={(e) =>
                  commitClipEdit((c) => ({
                    ...c,
                    subtitleStyle: { ...c.subtitleStyle, positionY: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#24D6A5]"
              />
            </div>

            {activeCue ? (
              <div className="space-y-1.5">
                <label htmlFor="active-cue-text" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                  Edit Active Caption ({formatTimecode(activeCue.start, true)})
                </label>
                <textarea
                  id="active-cue-text"
                  rows={2}
                  value={activeCue.text}
                  onChange={(e) => {
                    const nextText = e.target.value;
                    commitClipEdit((c) => ({
                      ...c,
                      cues: c.cues.map((q) =>
                        q.id === activeCue.id ? { ...q, text: nextText, words: undefined } : q
                      ),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
                />
              </div>
            ) : (
              <p className="text-xs text-[#525D73] dark:text-[#929BAD]">
                No subtitle cues in this clip range. Open Subtitle Editor to add captions or run speech recognition.
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                updateActiveProject((p) => ({
                  ...p,
                  clips: p.clips.map((c) => (c.id === clip.id ? clip : c)),
                }));
                addToast({ type: 'success', title: 'Clip changes saved locally' });
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12]"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Clip State</span>
            </button>
          </div>
        </div>
      </div>
    </StudioLayout>
  );
}
