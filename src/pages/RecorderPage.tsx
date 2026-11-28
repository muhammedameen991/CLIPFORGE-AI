import { useEffect, useRef, useState } from 'react';
import {
  Video,
  Monitor,
  Mic,
  MicOff,
  VideoOff,
  Circle,
  Pause,
  Play,
  Square,
  Download,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';
import { probeVideoMetadata } from '../engine/video-loader';
import { triggerBlobDownload } from '../engine/render-engine';
import { formatBytes, formatTimecode } from '../utils/format';

export function RecorderPage() {
  const { attachVideoToProject, navigate, addToast } = useStudio();

  const [captureSource, setCaptureSource] = useState<'camera' | 'screen'>('camera');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string>('');
  const [selectedMic, setSelectedMic] = useState<string>('');
  const [enableCamera, setEnableCamera] = useState(true);
  const [enableMic, setEnableMic] = useState(true);

  const [streamError, setStreamError] = useState<string | null>(null);
  const [streamReady, setStreamReady] = useState(false);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused' | 'stopped'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafLevelRef = useRef<number | null>(null);
  const recordedUrlRef = useRef<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);

  const stopTracksAndMeter = () => {
    if (rafLevelRef.current) {
      cancelAnimationFrame(rafLevelRef.current);
      rafLevelRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setStreamReady(false);
    setMicLevel(0);
  };

  const refreshDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const vids = devices.filter((d) => d.kind === 'videoinput');
      const auds = devices.filter((d) => d.kind === 'audioinput');
      setCameras(vids);
      setMics(auds);
      if (!selectedCamera && vids[0]) setSelectedCamera(vids[0].deviceId);
      if (!selectedMic && auds[0]) setSelectedMic(auds[0].deviceId);
    } catch {
      // ignore
    }
  };

  const startPreview = async () => {
    setStreamError(null);
    stopTracksAndMeter();

    if (captureSource === 'screen') {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setStreamError('Screen recording (getDisplayMedia) is unsupported in this browser or context.');
        return;
      }

      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: true,
        });

        const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
        if (displayStream.getAudioTracks().length > 0) {
          tracks.push(...displayStream.getAudioTracks());
        } else if (enableMic && navigator.mediaDevices?.getUserMedia) {
          try {
            const micStream = await navigator.mediaDevices.getUserMedia({
              audio: selectedMic
                ? { deviceId: { exact: selectedMic }, echoCancellation: true, noiseSuppression: true }
                : { echoCancellation: true, noiseSuppression: true },
              video: false,
            });
            micStreamRef.current = micStream;
            tracks.push(...micStream.getAudioTracks());
          } catch {
            // Continue screen share without mic if mic denied
          }
        }

        const combined = new MediaStream(tracks);
        const videoTrack = combined.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            if (recorderRef.current && recorderRef.current.state !== 'inactive') {
              recorderRef.current.stop();
            }
            stopTracksAndMeter();
          };
        }

        streamRef.current = combined;
        setStreamReady(true);
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = combined;
        }
      } catch (err) {
        const msg =
          err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')
            ? 'Screen capture permission was cancelled or denied. Click Initialize Screen Share to try again.'
            : err instanceof Error
              ? err.message
              : 'Could not start screen sharing.';
        setStreamError(msg);
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStreamError('Camera and microphone recording (getUserMedia) is unavailable in this browser context.');
      return;
    }

    if (!enableCamera && !enableMic) {
      setStreamError('Enable at least a camera or a microphone to start previewing.');
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: enableCamera
          ? selectedCamera
            ? { deviceId: { exact: selectedCamera }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } }
          : false,
        audio: enableMic
          ? selectedMic
            ? { deviceId: { exact: selectedMic }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true }
          : false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      setStreamReady(true);

      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
      }

      // Refresh labeled device list once permissions are granted
      await refreshDevices();

      // Live microphone meter
      if (enableMic && stream.getAudioTracks().length > 0) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length / 255;
          setMicLevel(Math.min(100, Math.round(avg * 220)));
          rafLevelRef.current = requestAnimationFrame(updateMeter);
        };
        updateMeter();
      }
    } catch (err) {
      const msg =
        err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
          ? 'Camera or microphone permission was denied. Allow access in your browser site settings and click Retry.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No matching camera or microphone device was detected on this system.'
            : err instanceof Error
              ? err.message
              : 'Could not access recording hardware.';
      setStreamError(msg);
    }
  };

  useEffect(() => {
    refreshDevices();
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      stopTracksAndMeter();
      if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRecording = () => {
    if (!streamRef.current) {
      setStreamError('Start camera/microphone preview before recording.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setStreamError('MediaRecorder API is unsupported in this browser.');
      return;
    }

    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
      setRecordedUrl(null);
      setRecordedBlob(null);
    }

    const candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType = candidates.find((t) => MediaRecorder.isTypeSupported(t)) || '';

    try {
      const recorder = mimeType
        ? new MediaRecorder(streamRef.current, { mimeType })
        : new MediaRecorder(streamRef.current);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        if (blob.size === 0) {
          setStreamError('Recording produced an empty file.');
          setRecState('idle');
          return;
        }
        const url = URL.createObjectURL(blob);
        recordedUrlRef.current = url;
        setRecordedBlob(blob);
        setRecordedUrl(url);
        setRecState('stopped');
        addToast({
          type: 'success',
          title: 'Recording captured',
          message: `${formatBytes(blob.size)} saved in browser memory.`,
        });
      };
      recorder.onerror = () => {
        setStreamError('MediaRecorder encountered a recording error.');
        setRecState('idle');
      };

      recorderRef.current = recorder;
      recorder.start(500);
      setElapsedSec(0);
      setRecState('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : 'Unable to start MediaRecorder.');
    }
  };

  const pauseRecording = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.pause();
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecState('paused');
    }
  };

  const resumeRecording = () => {
    if (recorderRef.current?.state === 'paused') {
      recorderRef.current.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
      setRecState('recording');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleSaveLocally = () => {
    if (!recordedBlob) return;
    const ext = recordedBlob.type.includes('mp4') ? 'mp4' : 'webm';
    triggerBlobDownload(recordedBlob, `freeclipmaker_recording_${Date.now()}.${ext}`);
  };

  const handleSendToWorkflow = async () => {
    if (!recordedBlob) return;
    setAttaching(true);
    try {
      const ext = recordedBlob.type.includes('mp4') ? 'mp4' : 'webm';
      const name = `recording_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
      const file = new File([recordedBlob], name, { type: recordedBlob.type || 'video/webm' });
      const { metadata, objectUrl } = await probeVideoMetadata(file, name, 'recording');
      await attachVideoToProject(file, metadata, objectUrl);
      stopTracksAndMeter();
      navigate('analysis');
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : 'Could not load recorded video into project.');
    } finally {
      setAttaching(false);
    }
  };

  return (
    <StudioLayout
      title="Live Recording Studio"
      subtitle="Capture camera, microphone, or screen directly in your browser using MediaRecorder"
    >
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Preview & Controls */}
        <div className="lg:col-span-8 space-y-4">
          <div className="cf-surface rounded-2xl overflow-hidden">
            <div className="aspect-video bg-[#090B10] relative flex items-center justify-center">
              {recState === 'stopped' && recordedUrl ? (
                <video
                  src={recordedUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain"
                />
              ) : (
                <video
                  ref={liveVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${
                    streamReady && (captureSource === 'screen' || enableCamera) ? 'block' : 'hidden'
                  }`}
                />
              )}

              {!streamReady && recState !== 'stopped' && (
                <div className="text-center p-6 space-y-3">
                  {captureSource === 'screen' ? (
                    <Monitor className="w-10 h-10 text-[#929BAD] mx-auto" aria-hidden="true" />
                  ) : (
                    <Video className="w-10 h-10 text-[#929BAD] mx-auto" aria-hidden="true" />
                  )}
                  <p className="text-sm text-[#929BAD]">
                    {captureSource === 'screen'
                      ? 'Click Initialize Screen Share to select a tab, window, or display.'
                      : 'Click Initialize Camera & Mic to request permissions and start preview.'}
                  </p>
                  <button
                    type="button"
                    onClick={startPreview}
                    className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors"
                  >
                    {captureSource === 'screen' ? 'Initialize Screen Share' : 'Initialize Camera & Mic'}
                  </button>
                </div>
              )}

              {(recState === 'recording' || recState === 'paused') && (
                <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-black/75 backdrop-blur-xs text-xs font-mono tabular-nums flex items-center gap-2 text-white">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      recState === 'recording' ? 'bg-rose-500' : 'bg-amber-400'
                    }`}
                  />
                  <span>{recState === 'recording' ? 'REC' : 'PAUSED'}</span>
                  <span>{formatTimecode(elapsedSec)}</span>
                </div>
              )}
            </div>

            {/* Transport Controls */}
            <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/10 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center gap-2">
                {recState === 'idle' || recState === 'stopped' ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={!streamReady}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 transition-colors"
                  >
                    <Circle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>{recState === 'stopped' ? 'Record Again' : 'Start Recording'}</span>
                  </button>
                ) : (
                  <>
                    {recState === 'recording' ? (
                      <button
                        type="button"
                        onClick={pauseRecording}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-black/10 dark:bg-white/[0.08] hover:bg-black/15 dark:hover:bg-white/[0.14] transition-colors"
                      >
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={resumeRecording}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#24D6A5] text-[#090B10] hover:opacity-90 transition-opacity"
                      >
                        <Play className="w-4 h-4" aria-hidden="true" />
                        <span>Resume</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-rose-600 text-white hover:bg-rose-500 transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  </>
                )}
              </div>

              {recState === 'stopped' && recordedBlob && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveLocally}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Save Locally ({formatBytes(recordedBlob.size)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSendToWorkflow}
                    disabled={attaching}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-50 transition-colors"
                  >
                    <span>{attaching ? 'Preparing…' : 'Send to AI Analysis'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {streamError && (
            <div
              role="alert"
              className="rounded-xl p-4 bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Recording Device / Permission Issue</p>
                  <p className="text-xs text-rose-300 mt-0.5">{streamError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={startPreview}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Right Device Settings */}
        <div className="lg:col-span-4 space-y-4">
          <div className="cf-surface rounded-2xl p-5 space-y-4">
            <h2 className="font-display font-semibold text-base">Capture Source</h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={recState === 'recording' || recState === 'paused'}
                onClick={() => {
                  stopTracksAndMeter();
                  setCaptureSource('camera');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  captureSource === 'camera'
                    ? 'border-[#7965FF] bg-[#7965FF]/15 text-[#111625] dark:text-[#F5F7FF]'
                    : 'border-black/10 dark:border-white/[0.08] text-[#929BAD]'
                }`}
              >
                <Video className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                disabled={recState === 'recording' || recState === 'paused'}
                onClick={() => {
                  stopTracksAndMeter();
                  setCaptureSource('screen');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  captureSource === 'screen'
                    ? 'border-[#24D6A5] bg-[#24D6A5]/15 text-[#111625] dark:text-[#F5F7FF]'
                    : 'border-black/10 dark:border-white/[0.08] text-[#929BAD]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Screen</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {captureSource === 'camera' && (
                <button
                  type="button"
                  onClick={() => setEnableCamera((v) => !v)}
                  className={`flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                    enableCamera
                      ? 'border-[#7965FF] bg-[#7965FF]/15 text-[#111625] dark:text-[#F5F7FF]'
                      : 'border-black/10 dark:border-white/[0.08] text-[#929BAD]'
                  }`}
                >
                  {enableCamera ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  <span>Camera {enableCamera ? 'On' : 'Off'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setEnableMic((v) => !v)}
                className={`flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                  enableMic
                    ? 'border-[#24D6A5] bg-[#24D6A5]/15 text-[#111625] dark:text-[#F5F7FF]'
                    : 'border-black/10 dark:border-white/[0.08] text-[#929BAD]'
                }`}
              >
                {enableMic ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>Mic {enableMic ? 'On' : 'Off'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="camera-select" className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]">
                Camera
              </label>
              <select
                id="camera-select"
                value={selectedCamera}
                onChange={(e) => setSelectedCamera(e.target.value)}
                disabled={!enableCamera || recState === 'recording'}
                className="w-full px-3 py-2 rounded-lg text-xs bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] disabled:opacity-50"
              >
                {cameras.length === 0 ? (
                  <option value="">Default camera</option>
                ) : (
                  cameras.map((cam, i) => (
                    <option key={cam.deviceId || i} value={cam.deviceId}>
                      {cam.label || `Camera ${i + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="mic-select" className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]">
                Microphone
              </label>
              <select
                id="mic-select"
                value={selectedMic}
                onChange={(e) => setSelectedMic(e.target.value)}
                disabled={!enableMic || recState === 'recording'}
                className="w-full px-3 py-2 rounded-lg text-xs bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] disabled:opacity-50"
              >
                {mics.length === 0 ? (
                  <option value="">Default microphone</option>
                ) : (
                  mics.map((m, i) => (
                    <option key={m.deviceId || i} value={m.deviceId}>
                      {m.label || `Microphone ${i + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>

            {enableMic && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#525D73] dark:text-[#929BAD]">
                  <span>Microphone Input Level</span>
                  <span className="font-mono tabular-nums">{micLevel}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#24D6A5] transition-all duration-75"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={startPreview}
              disabled={recState === 'recording'}
              className="w-full px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] disabled:opacity-50 transition-colors"
            >
              Apply Device Selection
            </button>
          </div>

          <div className="cf-surface rounded-2xl p-4 text-xs text-[#525D73] dark:text-[#929BAD] space-y-1.5 leading-relaxed">
            <p className="font-semibold text-[#111625] dark:text-[#F5F7FF]">
              Memory &amp; Long Recording Notice
            </p>
            <p>
              Recorded chunks are buffered in browser RAM until stopped. On 8 GB RAM laptops, keep single takes under 15–20 minutes and save locally before editing.
            </p>
          </div>
        </div>
      </div>
    </StudioLayout>
  );
}
