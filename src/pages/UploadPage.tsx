import React, { useRef, useState } from 'react';
import {
  Upload,
  Link2,
  FileVideo,
  Trash2,
  ArrowRight,
  AlertTriangle,
  XCircle,
  Sparkles,
  Sliders,
  Globe,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { EmbedCapturePanel } from '../components/EmbedCapturePanel';
import { useStudio } from '../context/StudioContext';
import { probeVideoMetadata, validateVideoFile } from '../engine/video-loader';
import {
  importVideoFromUrl,
  validateVideoImportUrl,
  type UrlImportProgress,
} from '../engine/url-importer';
import { formatBytes, formatTimecode, generateId } from '../utils/format';
import { buildDefaultClipStyle } from '../storage/database';

export function UploadPage() {
  const {
    activeProject,
    sourceUrl,
    settings,
    uploadMode,
    setUploadMode,
    attachVideoToProject,
    removeVideoFromProject,
    updateActiveProject,
    navigate,
    addToast,
  } = useStudio();

  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorPlatform, setErrorPlatform] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const [urlInput, setUrlInput] = useState('');
  const [urlImporting, setUrlImporting] = useState(false);
  const [urlProgress, setUrlProgress] = useState<UrlImportProgress | null>(null);

  const abortProbeRef = useRef(false);
  const urlAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const checkDurationWarning = (durationSec: number) => {
    const limitSec = settings.maxVideoDurationMin * 60;
    if (durationSec > limitSec) {
      setWarning(
        `Video duration (${formatTimecode(durationSec)}) exceeds your recommended ${settings.maxVideoDurationMin}-minute processing limit. Consider trimming shorter sections or enabling Low-Memory Mode in Settings.`
      );
    }
  };

  const processFile = async (file: File) => {
    setError(null);
    setErrorPlatform(null);
    setWarning(null);

    const validation = validateVideoFile(file, settings.maxImportSizeMb);
    if (!validation.valid) {
      setError(validation.error || 'Unsupported file.');
      return;
    }
    if (validation.warning) {
      setWarning(validation.warning);
    }

    abortProbeRef.current = false;
    setLoading(true);
    try {
      const { metadata, objectUrl } = await probeVideoMetadata(file, file.name, 'upload');
      if (abortProbeRef.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      await attachVideoToProject(file, metadata, objectUrl);
      checkDurationWarning(metadata.duration);
      addToast({
        type: 'success',
        title: 'Video loaded',
        message: `${metadata.fileName} (${metadata.width}×${metadata.height})`,
      });
    } catch (err) {
      if (!abortProbeRef.current) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to decode this video file in the browser.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorPlatform(null);
    setWarning(null);

    const check = validateVideoImportUrl(urlInput);
    if (!check.valid) {
      setError(check.error || 'Invalid video URL.');
      setErrorPlatform(check.unsupportedPlatform ?? null);
      return;
    }

    const controller = new AbortController();
    urlAbortRef.current = controller;
    setUrlImporting(true);
    setUrlProgress({
      receivedBytes: 0,
      totalBytes: null,
      percent: null,
      storageMode: 'memory',
      statusText: 'Connecting to remote host…',
    });

    try {
      const result = await importVideoFromUrl({
        url: check.normalizedUrl!,
        maxSizeMb: settings.maxImportSizeMb,
        signal: controller.signal,
        onProgress: (p) => setUrlProgress(p),
      });
      await attachVideoToProject(result.file, result.metadata, result.objectUrl);
      checkDurationWarning(result.metadata.duration);
      addToast({
        type: 'success',
        title: 'Direct video URL imported',
        message: `${result.metadata.fileName} (${result.metadata.width}×${result.metadata.height})`,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        addToast({ type: 'info', title: 'URL import cancelled' });
      } else {
        setError(err instanceof Error ? err.message : 'Unable to import video URL.');
      }
    } finally {
      setUrlImporting(false);
      setUrlProgress(null);
      urlAbortRef.current = null;
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleCancelLoad = () => {
    abortProbeRef.current = true;
    setLoading(false);
    addToast({ type: 'info', title: 'Selection cancelled' });
  };

  const handleCreateManualClip = async () => {
    if (!activeProject?.videoMeta) return;
    const dur = Math.min(30, Math.max(3, activeProject.videoMeta.duration));
    const clipId = generateId('clip');
    await updateActiveProject((prev) => ({
      ...prev,
      activeClipId: clipId,
      clips: [
        ...prev.clips,
        {
          id: clipId,
          projectId: prev.id,
          title: `Manual Clip ${prev.clips.length + 1}`,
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
          cues: [],
          audioVolume: 1,
          analysisMeta: {
            score: 100,
            reasons: ['Manual full-control edit'],
            speechDensity: 0,
            audioEnergy: 0,
            sceneAligned: false,
            hasFace: false,
          },
          exportStatus: 'not-exported',
        },
      ],
    }));
    navigate('editor');
  };

  const meta = activeProject?.videoMeta;

  return (
    <StudioLayout
      title="Video Import"
      subtitle="Load a local video file, fetch a CORS-enabled direct URL, or preview and capture a supported embed inside your browser"
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Import Source Switcher */}
        <div
          role="tablist"
          aria-label="Video import method"
          className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#10141D] border border-black/10 dark:border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={uploadMode === 'file'}
            onClick={() => {
              setUploadMode('file');
              setError(null);
              setErrorPlatform(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              uploadMode === 'file'
                ? 'bg-[#7965FF] text-white'
                : 'text-[#525D73] dark:text-[#929BAD] hover:text-[#111625] dark:hover:text-[#F5F7FF]'
            }`}
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Local File Upload</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={uploadMode === 'url'}
            onClick={() => {
              setUploadMode('url');
              setError(null);
              setErrorPlatform(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              uploadMode === 'url'
                ? 'bg-[#7965FF] text-white'
                : 'text-[#525D73] dark:text-[#929BAD] hover:text-[#111625] dark:hover:text-[#F5F7FF]'
            }`}
          >
            <Link2 className="w-4 h-4" aria-hidden="true" />
            <span>Direct Video URL</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={uploadMode === 'embed'}
            onClick={() => {
              setUploadMode('embed');
              setError(null);
              setErrorPlatform(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              uploadMode === 'embed'
                ? 'bg-[#7965FF] text-white'
                : 'text-[#525D73] dark:text-[#929BAD] hover:text-[#111625] dark:hover:text-[#F5F7FF]'
            }`}
          >
            <Globe className="w-4 h-4" aria-hidden="true" />
            <span>Embed &amp; Capture</span>
          </button>
        </div>

        {uploadMode === 'file' ? (
          /* Local File Drop Zone */
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`cf-surface rounded-2xl p-8 text-center transition-colors border-2 border-dashed ${
              dragActive
                ? 'border-[#7965FF] bg-[#7965FF]/10'
                : 'border-black/15 dark:border-white/[0.12]'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-[#7965FF]/15 text-[#7965FF] flex items-center justify-center mx-auto mb-4">
              <Upload className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display font-bold text-lg">
              {dragActive ? 'Drop video to load locally' : 'Drag and drop your video here'}
            </h2>
            <p className="text-sm text-[#525D73] dark:text-[#929BAD] mt-1 max-w-lg mx-auto">
              Supports MP4, MOV, WebM, and MKV (subject to browser codec decoding). Configured max size: {settings.maxImportSizeMb} MB. Files stay strictly on your device.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <input
                ref={fileInputRef}
                id="video-upload-input"
                type="file"
                accept="video/*,.mp4,.mov,.webm,.mkv,.m4v"
                onChange={handleFileChange}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-50 transition-colors"
              >
                {loading ? 'Reading Video Metadata…' : 'Choose Video File'}
              </button>
              {loading && (
                <button
                  type="button"
                  onClick={handleCancelLoad}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 transition-colors"
                >
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  Cancel Selection
                </button>
              )}
            </div>
          </div>
        ) : uploadMode === 'url' ? (
          /* Dedicated Direct Video URL Import Panel */
          <form onSubmit={handleUrlImport} className="cf-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#24D6A5]/15 text-[#24D6A5] flex items-center justify-center shrink-0">
                <Link2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base">Import Direct Video URL</h2>
                <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 leading-relaxed">
                  Paste a direct HTTP/HTTPS link to an MP4, WebM, or MOV file hosted with browser CORS access enabled. Streams straight into OPFS/local browser storage without a backend server.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="video-url-input" className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]">
                Direct Video File URL
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="video-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  disabled={urlImporting}
                  placeholder="https://cdn.example.com/videos/talk.mp4"
                  className="flex-1 px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF] disabled:opacity-60"
                />
                {urlImporting ? (
                  <button
                    type="button"
                    onClick={() => urlAbortRef.current?.abort()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 shrink-0"
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Cancel Import</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!urlInput.trim()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-50 shrink-0 transition-colors"
                  >
                    <span>Fetch &amp; Verify Video</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {urlProgress && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#111625] dark:text-[#F5F7FF] font-medium">
                    {urlProgress.statusText}
                  </span>
                  <span className="font-mono tabular-nums text-[#24D6A5]">
                    {formatBytes(urlProgress.receivedBytes)}
                    {urlProgress.totalBytes ? ` / ${formatBytes(urlProgress.totalBytes)}` : ''}
                    {urlProgress.percent !== null ? ` (${urlProgress.percent}%)` : ''}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#24D6A5] transition-all duration-150"
                    style={{ width: `${urlProgress.percent ?? 35}%` }}
                  />
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#525D73] dark:text-[#929BAD] leading-relaxed">
              Browser-only note: Social media page links (YouTube, Instagram, TikTok, Facebook) cannot be fetched as raw files directly. Use Embed &amp; Capture for supported embed playback or Local File Upload for files on disk. Max import size: {settings.maxImportSizeMb} MB.
            </p>
          </form>
        ) : (
          <EmbedCapturePanel
            onSwitchMode={(mode) => {
              setUploadMode(mode);
              setError(null);
              setErrorPlatform(null);
            }}
          />
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl p-4 bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
              <div>
                <p className="font-semibold text-rose-200">
                  {errorPlatform
                    ? `${errorPlatform} Page Links Are Unsupported in Browser-Only Mode`
                    : 'Video Could Not Be Imported'}
                </p>
                <p className="text-xs mt-0.5 leading-relaxed">{error}</p>
              </div>
            </div>
            {uploadMode === 'url' && (
              <button
                type="button"
                onClick={() => {
                  setUploadMode('file');
                  setError(null);
                  setErrorPlatform(null);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white shrink-0 transition-colors"
              >
                Use Local Video Upload
              </button>
            )}
          </div>
        )}

        {warning && (
          <div className="rounded-xl p-4 bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            <p className="text-xs leading-relaxed">{warning}</p>
          </div>
        )}

        {/* Loaded Video Preview & Metadata */}
        {meta && sourceUrl && (
          <div className="cf-surface rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileVideo className="w-5 h-5 text-[#24D6A5] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-base truncate">
                    {meta.fileName}
                  </h3>
                  <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums">
                    {formatBytes(meta.fileSize)} · {formatTimecode(meta.duration)} · {meta.width}×{meta.height} ·{' '}
                    {meta.hasAudio ? 'Audio detected' : 'No audio track detected'}
                    {meta.opfsFileName ? ' · OPFS' : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={removeVideoFromProject}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Remove Video
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-black aspect-video max-h-[420px] flex items-center justify-center">
              <video
                src={sourceUrl}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/10 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={handleCreateManualClip}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors"
              >
                <Sliders className="w-4 h-4" aria-hidden="true" />
                Skip to Manual Clip Editor
              </button>

              <button
                type="button"
                onClick={() => navigate('analysis')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Continue to AI Analysis</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </StudioLayout>
  );
}
