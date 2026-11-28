import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  AlertTriangle,
  Circle,
  Pause,
  Play,
  Square,
  XCircle,
  Trash2,
  Download,
  Sliders,
  Sparkles,
  Scissors,
  ShieldCheck,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  parseEmbedSourceUrl,
  validateClipSelectionRange,
  type ParsedEmbedSource,
} from '../engine/embed-parser';
import { trimCaptureWithFFmpeg } from '../engine/ffmpeg-engine';
import { triggerBlobDownload } from '../engine/render-engine';
import { probeVideoMetadata } from '../engine/video-loader';
import { saveBlobToOpfs } from '../storage/opfs';
import { formatBytes, formatTimecode, generateId } from '../utils/format';
import type { VideoMetadata } from '../types';
import {
  EmbedPlayerFrame,
  type EmbedPlayerHandle,
  type EmbedVideoInfo,
} from './EmbedPlayerFrame';
import { EmbedClipTimeline } from './EmbedClipTimeline';

type CaptureStatus = 'idle' | 'requesting' | 'recording' | 'paused' | 'stopped';

interface EmbedCapturePanelProps {
  onSwitchMode: (mode: 'file' | 'url' | 'embed') => void;
}

export function EmbedCapturePanel({ onSwitchMode }: EmbedCapturePanelProps) {
  const {
    capabilities,
    settings,
    attachVideoToProject,
    navigate,
    addToast,
  } = useStudio();

  // Step 1: URL & Embed state
  const [urlInput, setUrlInput] = useState('');
  const [loadedSource, setLoadedSource] = useState<ParsedEmbedSource | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlErrorSource, setUrlErrorSource] = useState<ParsedEmbedSource | null>(null);

  // Step 2: Embedded playback & clip timeline state
  const playerRef = useRef<EmbedPlayerHandle | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [videoInfo, setVideoInfo] = useState<EmbedVideoInfo | null>(null);
  const [embedError, setEmbedError] = useState<string | null>(null);

  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(30);
  const initializedBoundsForIdRef = useRef<string | null>(null);

  // Step 3: User-authorized browser capture state
  const [includeTabAudio, setIncludeTabAudio] = useState(true);
  const [includeMicAudio, setIncludeMicAudio] = useState(false);
  const [autoPlayOnCapture, setAutoPlayOnCapture] = useState(true);
  const [autoStopAtSegmentEnd, setAutoStopAtSegmentEnd] = useState(true);

  const [captureStatus, setCaptureStatus] = useState<CaptureStatus>('idle');
  const [captureElapsedSec, setCaptureElapsedSec] = useState(0);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

  // Step 4: Captured recording, optional FFmpeg trim, and import state
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedMeta, setCapturedMeta] = useState<VideoMetadata | null>(null);

  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [trimming, setTrimming] = useState(false);
  const [trimProgress, setTrimProgress] = useState(0);
  const [trimStatusText, setTrimStatusText] = useState('');
  const [trimError, setTrimError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Refs for cleanup & lifecycle safety
  const displayStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const captureCancelledRef = useRef(false);
  const capturedUrlRef = useRef<string | null>(null);
  const trimAbortRef = useRef<AbortController | null>(null);

  const releaseCaptureResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (displayStreamRef.current) {
      displayStreamRef.current.getTracks().forEach((t) => t.stop());
      displayStreamRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
  };

  const clearTemporaryRecording = () => {
    if (capturedUrlRef.current) {
      URL.revokeObjectURL(capturedUrlRef.current);
      capturedUrlRef.current = null;
    }
    setCapturedFile(null);
    setCapturedUrl(null);
    setCapturedMeta(null);
    setTrimError(null);
    setTrimStart(0);
    setTrimEnd(0);
    setCaptureStatus('idle');
    setCaptureElapsedSec(0);
  };

  useEffect(() => {
    return () => {
      captureCancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      releaseCaptureResources();
      trimAbortRef.current?.abort();
      if (capturedUrlRef.current) {
        URL.revokeObjectURL(capturedUrlRef.current);
      }
    };
  }, []);

  const handleLoadEmbed = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    setUrlErrorSource(null);
    setEmbedError(null);
    setCaptureError(null);
    setCaptureNotice(null);

    const parsed = parseEmbedSourceUrl(urlInput);
    if (!parsed.valid) {
      setUrlError(parsed.error || 'Unsupported or invalid embed URL.');
      setUrlErrorSource(parsed);
      setLoadedSource(null);
      return;
    }

    initializedBoundsForIdRef.current = null;
    setPlayerReady(false);
    setIsPlaying(false);
    setCurrentTime(parsed.initialStartSec || 0);
    setDuration(null);
    setVideoInfo(null);
    setStartTime(parsed.initialStartSec || 0);
    setEndTime((parsed.initialStartSec || 0) + 30);
    setLoadedSource(parsed);
  };

  const handlePlaybackState = (state: {
    ready: boolean;
    playing: boolean;
    currentTime: number;
    duration: number | null;
    info: EmbedVideoInfo | null;
  }) => {
    setPlayerReady(state.ready);
    setIsPlaying(state.playing);
    setCurrentTime(state.currentTime);
    setDuration(state.duration);
    setVideoInfo(state.info);

    const sourceKey = loadedSource ? `${loadedSource.provider}:${loadedSource.videoId}` : null;
    if (
      sourceKey &&
      state.ready &&
      state.duration &&
      state.duration > 1 &&
      initializedBoundsForIdRef.current !== sourceKey
    ) {
      initializedBoundsForIdRef.current = sourceKey;
      const initStart = Math.min(
        loadedSource?.initialStartSec || 0,
        Math.max(0, state.duration - 2)
      );
      const initEnd = Math.min(state.duration, initStart + 30);
      setStartTime(Number(initStart.toFixed(1)));
      setEndTime(Number(Math.max(initStart + 1, initEnd).toFixed(1)));
    }
  };

  const rangeCheck = validateClipSelectionRange(startTime, endTime, duration);
  const captureSupported = capabilities.getDisplayMedia && capabilities.mediaRecorder;

  const startAuthorizedCapture = async () => {
    if (!loadedSource?.valid || !rangeCheck.valid) return;
    if (!captureSupported) {
      setCaptureError(
        'This browser does not support getDisplayMedia or MediaRecorder. Use Local Video Upload or a desktop Chromium/Firefox browser.'
      );
      return;
    }

    setCaptureError(null);
    setCaptureNotice(null);
    clearTemporaryRecording();
    captureCancelledRef.current = false;
    setCaptureStatus('requesting');

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
        },
        audio: includeTabAudio,
      });

      if (captureCancelledRef.current) {
        displayStream.getTracks().forEach((t) => t.stop());
        setCaptureStatus('idle');
        return;
      }

      displayStreamRef.current = displayStream;
      const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];

      if (displayStream.getAudioTracks().length > 0) {
        tracks.push(...displayStream.getAudioTracks());
      } else if (includeMicAudio && navigator.mediaDevices?.getUserMedia) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
          micStreamRef.current = micStream;
          tracks.push(...micStream.getAudioTracks());
        } catch {
          setCaptureNotice(
            'Display share had no audio track and microphone access was unavailable; capturing video track.'
          );
        }
      }

      const combinedStream = new MediaStream(tracks);
      const candidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const mimeType = candidates.find((t) => MediaRecorder.isTypeSupported(t)) || '';

      const recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        releaseCaptureResources();
        chunksRef.current = [];
        setCaptureStatus('idle');
        setCaptureError('MediaRecorder encountered an encoding error during capture.');
      };

      recorder.onstop = async () => {
        releaseCaptureResources();
        if (captureCancelledRef.current) {
          chunksRef.current = [];
          setCaptureStatus('idle');
          setCaptureElapsedSec(0);
          return;
        }

        const finalMime = mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setCaptureStatus('idle');
          setCaptureError(
            'Capture stopped with an empty recording (0 bytes). Ensure a visible tab or window is selected before stopping.'
          );
          return;
        }

        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        const fileName = `embed_capture_${loadedSource.provider || 'clip'}_${stamp}.${ext}`;
        const file = new File([blob], fileName, { type: finalMime });

        try {
          const { metadata, objectUrl } = await probeVideoMetadata(file, fileName, 'embed-capture', {
            sourceUrl: loadedSource.canonicalUrl,
            embedProvider: loadedSource.providerLabel,
          });
          if (capturedUrlRef.current) {
            URL.revokeObjectURL(capturedUrlRef.current);
          }
          capturedUrlRef.current = objectUrl;
          setCapturedFile(file);
          setCapturedUrl(objectUrl);
          setCapturedMeta(metadata);
          setTrimStart(0);
          setTrimEnd(Number(Math.max(0.5, metadata.duration).toFixed(2)));
          setCaptureStatus('stopped');
          addToast({
            type: 'success',
            title: 'Capture created',
            message: `${formatTimecode(metadata.duration)} · ${formatBytes(file.size)}`,
          });
        } catch (probeErr) {
          setCaptureStatus('idle');
          setCaptureError(
            probeErr instanceof Error
              ? probeErr.message
              : 'The captured recording could not be decoded by this browser.'
          );
        }
      };

      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (!captureCancelledRef.current && recorder.state !== 'inactive') {
            setCaptureNotice('Browser screen sharing ended; finalizing recorded segment.');
            recorder.stop();
          }
        };
      }

      recorderRef.current = recorder;
      recorder.start(500);
      setCaptureElapsedSec(0);
      setCaptureStatus('recording');

      timerRef.current = window.setInterval(() => {
        setCaptureElapsedSec((prev) => prev + 1);
      }, 1000);

      // Optional user-configured playback sync for the selected segment
      if (loadedSource.supportsApiControls && playerReady && autoPlayOnCapture) {
        playerRef.current?.reviewSegment(startTime, endTime);
      }
      if (
        loadedSource.supportsApiControls &&
        playerReady &&
        autoStopAtSegmentEnd &&
        rangeCheck.duration >= 1
      ) {
        autoStopTimerRef.current = window.setTimeout(() => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        }, Math.round(rangeCheck.duration * 1000) + 350);
      }
    } catch (err) {
      releaseCaptureResources();
      setCaptureStatus('idle');
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setCaptureError(
          'Capture permission was denied or dismissed. Authorize a tab or window share to record.'
        );
      } else if (err instanceof DOMException && err.name === 'AbortError') {
        setCaptureError('Screen/tab capture picker was cancelled.');
      } else if (err instanceof DOMException && err.name === 'NotSupportedError') {
        setCaptureError(
          'Browser display capture is not supported in this environment or browser tab context. Try desktop Chrome/Firefox or use Local Video Upload.'
        );
      } else {
        setCaptureError(err instanceof Error ? err.message : 'Unable to start browser capture.');
      }
    }
  };

  const pauseCapture = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.pause();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (autoStopTimerRef.current !== null) {
        window.clearTimeout(autoStopTimerRef.current);
        autoStopTimerRef.current = null;
      }
      playerRef.current?.pause();
      setCaptureStatus('paused');
    }
  };

  const resumeCapture = () => {
    if (recorderRef.current?.state === 'paused') {
      recorderRef.current.resume();
      timerRef.current = window.setInterval(() => {
        setCaptureElapsedSec((prev) => prev + 1);
      }, 1000);
      setCaptureStatus('recording');
    }
  };

  const stopCapture = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      playerRef.current?.pause();
      recorderRef.current.stop();
    }
  };

  const cancelCapture = () => {
    captureCancelledRef.current = true;
    playerRef.current?.pause();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    releaseCaptureResources();
    chunksRef.current = [];
    setCaptureStatus('idle');
    setCaptureElapsedSec(0);
    setCaptureNotice('Capture cancelled and discarded.');
  };

  const handleFfmpegTrim = async () => {
    if (!capturedFile || !capturedMeta) return;
    if (trimEnd <= trimStart || trimEnd - trimStart < 0.5) {
      setTrimError('Trim end time must be at least 0.5s after trim start.');
      return;
    }

    setTrimError(null);
    const controller = new AbortController();
    trimAbortRef.current = controller;
    setTrimming(true);
    setTrimProgress(5);
    setTrimStatusText('Loading FFmpeg WebAssembly…');

    try {
      const mp4File = await trimCaptureWithFFmpeg({
        file: capturedFile,
        startTime: trimStart,
        endTime: trimEnd,
        lowMemoryMode: settings.lowMemoryMode,
        signal: controller.signal,
        onProgress: (pct, msg) => {
          setTrimProgress(pct);
          setTrimStatusText(msg);
        },
      });

      const { metadata, objectUrl } = await probeVideoMetadata(
        mp4File,
        mp4File.name,
        'embed-capture',
        {
          sourceUrl: loadedSource?.canonicalUrl,
          embedProvider: loadedSource?.providerLabel,
        }
      );

      if (capturedUrlRef.current) {
        URL.revokeObjectURL(capturedUrlRef.current);
      }
      capturedUrlRef.current = objectUrl;
      setCapturedFile(mp4File);
      setCapturedUrl(objectUrl);
      setCapturedMeta(metadata);
      setTrimStart(0);
      setTrimEnd(Number(Math.max(0.5, metadata.duration).toFixed(2)));
      addToast({
        type: 'success',
        title: 'Local MP4 trim complete',
        message: `${formatTimecode(metadata.duration)} · ${formatBytes(mp4File.size)}`,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        addToast({ type: 'info', title: 'FFmpeg processing cancelled' });
      } else {
        setTrimError(err instanceof Error ? err.message : 'FFmpeg processing failed.');
      }
    } finally {
      setTrimming(false);
      trimAbortRef.current = null;
    }
  };

  const handleImportRecording = async (destination: 'editor' | 'analysis') => {
    if (!capturedFile || !capturedMeta) return;
    setImporting(true);
    try {
      let finalFile: File = capturedFile;
      let opfsFileName: string | undefined;

      // Persist large captures in OPFS when supported
      const opfsSaved = await saveBlobToOpfs(
        `${generateId('cap')}_${capturedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        capturedFile,
        capturedFile.type || 'video/webm',
        capturedFile.name
      );
      if (opfsSaved) {
        finalFile = opfsSaved.file;
        opfsFileName = opfsSaved.opfsFileName;
      }

      const freshObjectUrl = URL.createObjectURL(finalFile);
      const finalMeta: VideoMetadata = {
        ...capturedMeta,
        opfsFileName,
      };

      await attachVideoToProject(finalFile, finalMeta, freshObjectUrl, {
        createInitialClip: destination === 'editor',
        clipTitle: videoInfo?.title ? `${videoInfo.title.slice(0, 42)}` : 'Captured Segment',
      });

      clearTemporaryRecording();
      addToast({
        type: 'success',
        title: 'Recording imported',
        message:
          destination === 'editor'
            ? 'Opened in Clip Editor for trimming, framing, subtitles, and export.'
            : 'Ready for local speech transcription and clip analysis.',
      });
      navigate(destination);
    } catch (err) {
      setCaptureError(
        err instanceof Error ? err.message : 'Unable to import recording into project.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Step 1: Embed URL Form */}
      <form onSubmit={handleLoadEmbed} className="cf-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#7965FF]/15 text-[#7965FF] flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base">Embed &amp; Capture</h2>
            <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 leading-relaxed">
              Paste a supported embed link (YouTube, Vimeo, Dailymotion, or Loom), preview inside the official player, select your clip timestamps, and optionally run a user-authorized browser capture where permitted.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="embed-url-input"
            className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]"
          >
            Video Watch or Embed URL
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="embed-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
              className="flex-1 px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            />
            <button
              type="submit"
              disabled={!urlInput.trim() || captureStatus === 'recording'}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-50 shrink-0 transition-colors"
            >
              <span>Load Embed</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="text-[11px] text-[#525D73] dark:text-[#929BAD] leading-relaxed">
          Supported providers: YouTube (Official IFrame Player API), Vimeo, Dailymotion, and Loom. DRM streaming services and restricted social pages are blocked automatically. Nothing is recorded when you paste a URL.
        </p>
      </form>

      {/* URL Validation / Unsupported Platform Error */}
      {urlError && (
        <div
          role="alert"
          className="rounded-xl p-4 bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
            <div>
              <p className="font-semibold text-rose-200">
                {urlErrorSource?.unsupportedPlatform
                  ? `${urlErrorSource.unsupportedPlatform} Cannot Be Embedded Here`
                  : 'Invalid or Unsupported Embed Link'}
              </p>
              <p className="text-xs mt-0.5 leading-relaxed">{urlError}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {urlErrorSource?.isDirectVideoHint && (
              <button
                type="button"
                onClick={() => onSwitchMode('url')}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#24D6A5]/20 text-[#24D6A5] hover:bg-[#24D6A5]/30 transition-colors"
              >
                Use Direct Video URL
              </button>
            )}
            <button
              type="button"
              onClick={() => onSwitchMode('file')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              Use Local Video Upload
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Official Embedded Player + Clip Selection Timeline */}
      {loadedSource?.valid && (
        <div className="space-y-6">
          <EmbedPlayerFrame
            ref={playerRef}
            source={loadedSource}
            onPlaybackStateChange={handlePlaybackState}
            onEmbedError={(msg) => setEmbedError(msg)}
          />

          {embedError ? (
            <div
              role="alert"
              className="rounded-xl p-4 bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Provider Restricted Embedded Playback</p>
                  <p className="text-xs text-rose-300 mt-0.5 leading-relaxed">{embedError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSwitchMode('file')}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white shrink-0"
              >
                Use Local Video Upload
              </button>
            </div>
          ) : (
            <>
              <EmbedClipTimeline
                supportsApiControls={Boolean(loadedSource.supportsApiControls)}
                playerReady={playerReady}
                isPlaying={isPlaying}
                currentTime={currentTime}
                duration={duration}
                startTime={startTime}
                endTime={endTime}
                onChangeStart={setStartTime}
                onChangeEnd={setEndTime}
                onPlay={() => playerRef.current?.play()}
                onPause={() => playerRef.current?.pause()}
                onSeek={(sec) => playerRef.current?.seekTo(sec)}
                onReviewSegment={() => playerRef.current?.reviewSegment(startTime, endTime)}
              />

              {/* Step 3: User-Authorized Capture Workflow */}
              <div className="cf-surface rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-display font-semibold text-base flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#24D6A5]" aria-hidden="true" />
                      <span>User-Authorized Browser Capture</span>
                    </h3>
                    <p className="text-xs text-[#525D73] dark:text-[#929BAD] max-w-2xl leading-relaxed">
                      Cross-origin iframe media cannot be extracted directly. Clicking Capture below opens your browser&apos;s permission picker (<code className="font-mono">getDisplayMedia</code>) so you explicitly select the tab or window to record locally where permitted by the content owner and browser.
                    </p>
                  </div>

                  {/* Genuine Capture Status Badge */}
                  <div className="px-3 py-1.5 rounded-lg bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.08] text-xs font-mono tabular-nums flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        captureStatus === 'recording'
                          ? 'bg-rose-500'
                          : captureStatus === 'paused'
                            ? 'bg-amber-400'
                            : captureStatus === 'requesting'
                              ? 'bg-[#7965FF]'
                              : captureStatus === 'stopped'
                                ? 'bg-[#24D6A5]'
                                : 'bg-[#929BAD]/50'
                      }`}
                    />
                    <span>
                      {captureStatus === 'idle' && 'Idle'}
                      {captureStatus === 'requesting' && 'Awaiting Browser Permission…'}
                      {captureStatus === 'recording' && `Recording · ${formatTimecode(captureElapsedSec)}`}
                      {captureStatus === 'paused' && `Paused · ${formatTimecode(captureElapsedSec)}`}
                      {captureStatus === 'stopped' && 'Recording Ready'}
                    </span>
                  </div>
                </div>

                {!captureSupported && (
                  <div
                    role="alert"
                    className="rounded-xl p-3.5 bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <span>
                      Your current browser does not expose <code className="font-mono">getDisplayMedia</code> or <code className="font-mono">MediaRecorder</code>. Use desktop Chrome, Edge, or Firefox, or upload a local video file directly.
                    </span>
                    <button
                      type="button"
                      onClick={() => onSwitchMode('file')}
                      className="px-3 py-1.5 rounded-lg font-semibold bg-white/10 hover:bg-white/20 text-white shrink-0"
                    >
                      Local Video Upload
                    </button>
                  </div>
                )}

                {/* Capture Permissions & Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.06] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeTabAudio}
                      disabled={captureStatus === 'recording' || captureStatus === 'paused'}
                      onChange={(e) => setIncludeTabAudio(e.target.checked)}
                      className="mt-0.5 accent-[#7965FF]"
                    />
                    <span>
                      <strong className="block text-[#111625] dark:text-[#F5F7FF]">
                        Request Tab / Display Audio
                      </strong>
                      <span className="text-[#525D73] dark:text-[#929BAD]">
                        Enable &ldquo;Share tab audio&rdquo; in your browser picker when selecting this tab.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.06] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeMicAudio}
                      disabled={captureStatus === 'recording' || captureStatus === 'paused'}
                      onChange={(e) => setIncludeMicAudio(e.target.checked)}
                      className="mt-0.5 accent-[#24D6A5]"
                    />
                    <span>
                      <strong className="block text-[#111625] dark:text-[#F5F7FF]">
                        Include Microphone Fallback
                      </strong>
                      <span className="text-[#525D73] dark:text-[#929BAD]">
                        Requests mic audio only if display sharing provides no audio track.
                      </span>
                    </span>
                  </label>

                  {loadedSource.supportsApiControls && (
                    <>
                      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.06] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoPlayOnCapture}
                          disabled={captureStatus === 'recording' || captureStatus === 'paused'}
                          onChange={(e) => setAutoPlayOnCapture(e.target.checked)}
                          className="mt-0.5 accent-[#7965FF]"
                        />
                        <span>
                          <strong className="block text-[#111625] dark:text-[#F5F7FF]">
                            Play Selected Segment on Start
                          </strong>
                          <span className="text-[#525D73] dark:text-[#929BAD]">
                            Seeks to {formatTimecode(startTime)} and plays once permission is granted.
                          </span>
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.06] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoStopAtSegmentEnd}
                          disabled={captureStatus === 'recording' || captureStatus === 'paused'}
                          onChange={(e) => setAutoStopAtSegmentEnd(e.target.checked)}
                          className="mt-0.5 accent-[#24D6A5]"
                        />
                        <span>
                          <strong className="block text-[#111625] dark:text-[#F5F7FF]">
                            Auto-Stop at Segment End
                          </strong>
                          <span className="text-[#525D73] dark:text-[#929BAD]">
                            Stops after {rangeCheck.valid ? formatTimecode(rangeCheck.duration) : '--:--'} (you can also stop manually anytime).
                          </span>
                        </span>
                      </label>
                    </>
                  )}
                </div>

                {/* Capture Action Buttons */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {captureStatus === 'idle' || captureStatus === 'stopped' ? (
                    <button
                      type="button"
                      disabled={!captureSupported || !rangeCheck.valid}
                      onClick={startAuthorizedCapture}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 transition-colors"
                    >
                      <Circle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>
                        {captureStatus === 'stopped'
                          ? 'Capture Another Segment'
                          : 'Start Authorized Capture'}
                      </span>
                    </button>
                  ) : captureStatus === 'requesting' ? (
                    <button
                      type="button"
                      onClick={cancelCapture}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition-colors"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Cancel Permission Request</span>
                    </button>
                  ) : (
                    <>
                      {captureStatus === 'recording' ? (
                        <button
                          type="button"
                          onClick={pauseCapture}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-black/10 dark:bg-white/[0.08] hover:bg-white/[0.14] transition-colors"
                        >
                          <Pause className="w-4 h-4" aria-hidden="true" />
                          <span>Pause</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={resumeCapture}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#24D6A5] text-[#090B10] hover:opacity-90 transition-opacity"
                        >
                          <Play className="w-4 h-4" aria-hidden="true" />
                          <span>Resume</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={stopCapture}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Stop &amp; Save Recording</span>
                      </button>

                      <button
                        type="button"
                        onClick={cancelCapture}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition-colors"
                      >
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        <span>Cancel Capture</span>
                      </button>
                    </>
                  )}
                </div>

                {captureNotice && (
                  <p className="text-xs text-[#24D6A5]">{captureNotice}</p>
                )}

                {captureError && (
                  <div
                    role="alert"
                    className="rounded-xl p-3.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{captureError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSwitchMode('file')}
                      className="px-3 py-1.5 rounded-lg font-semibold bg-white/10 hover:bg-white/20 text-white shrink-0 transition-colors"
                    >
                      Use Local Video Upload
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Step 4: Real Recording Preview, Optional Local FFmpeg Trim, Delete & Import */}
      {capturedFile && capturedUrl && capturedMeta && (
        <div className="cf-surface rounded-2xl p-5 space-y-5 border border-[#24D6A5]/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base">
                Captured Recording Ready
              </h3>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums mt-0.5">
                {capturedMeta.fileName} · {formatTimecode(capturedMeta.duration)} ·{' '}
                {capturedMeta.width}×{capturedMeta.height} · {formatBytes(capturedMeta.fileSize)} ·{' '}
                {capturedMeta.hasAudio ? 'Audio detected' : 'Video only'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerBlobDownload(capturedFile, capturedFile.name)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-white/[0.12] transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Raw</span>
              </button>
              <button
                type="button"
                disabled={trimming || importing}
                onClick={clearTemporaryRecording}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete Temporary Recording</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden bg-black aspect-video max-h-[380px] flex items-center justify-center">
            <video
              src={capturedUrl}
              controls
              playsInline
              className="w-full h-full object-contain"
            />
          </div>

          {/* Optional Local FFmpeg.wasm Trim & MP4 Normalization */}
          <div className="rounded-xl bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Scissors className="w-4 h-4 text-[#7965FF]" aria-hidden="true" />
                <span>Optional Local Trim &amp; MP4 Conversion (FFmpeg.wasm)</span>
              </div>
              <span className="text-[11px] text-[#525D73] dark:text-[#929BAD]">
                Loads FFmpeg only if clicked{settings.lowMemoryMode ? ' · Low-Memory 720p cap active' : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-[#525D73] dark:text-[#929BAD] block">Trim Start (sec)</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, capturedMeta.duration - 0.5)}
                  step={0.1}
                  value={trimStart}
                  disabled={trimming}
                  onChange={(e) => setTrimStart(Math.max(0, Number(e.target.value) || 0))}
                  className="w-28 px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums bg-white dark:bg-[#151B27] border border-black/10 dark:border-white/[0.1]"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-[#525D73] dark:text-[#929BAD] block">Trim End (sec)</span>
                <input
                  type="number"
                  min={0.5}
                  max={Math.max(0.5, capturedMeta.duration)}
                  step={0.1}
                  value={trimEnd}
                  disabled={trimming}
                  onChange={(e) =>
                    setTrimEnd(
                      Math.min(capturedMeta.duration, Math.max(0.5, Number(e.target.value) || 0.5))
                    )
                  }
                  className="w-28 px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums bg-white dark:bg-[#151B27] border border-black/10 dark:border-white/[0.1]"
                />
              </label>

              {trimming ? (
                <button
                  type="button"
                  onClick={() => trimAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Cancel Trim</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFfmpegTrim}
                  disabled={importing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7965FF]/20 text-[#6852F5] dark:text-[#F5F7FF] border border-[#7965FF]/40 hover:bg-[#7965FF]/30 disabled:opacity-50"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Trim &amp; Convert to MP4</span>
                </button>
              )}
            </div>

            {trimming && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7965FF]" />
                    <span>{trimStatusText}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[#24D6A5]">{trimProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#7965FF] transition-all duration-150"
                    style={{ width: `${trimProgress}%` }}
                  />
                </div>
              </div>
            )}

            {trimError && (
              <p className="text-xs text-rose-300">{trimError}</p>
            )}
          </div>

          {/* Import Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/10 dark:border-white/[0.06]">
            <button
              type="button"
              disabled={trimming || importing}
              onClick={() => handleImportRecording('analysis')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] disabled:opacity-50 transition-colors"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Import &amp; Run AI Analysis</span>
            </button>

            <button
              type="button"
              disabled={trimming || importing}
              onClick={() => handleImportRecording('editor')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#24D6A5] text-[#090B10] hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <Sliders className="w-4 h-4" aria-hidden="true" />
              <span>{importing ? 'Importing…' : 'Import to Editor'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
