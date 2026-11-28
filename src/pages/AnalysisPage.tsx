import { useRef, useState } from 'react';
import {
  Sparkles,
  Play,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { ModelManagerPanel } from '../components/ModelManagerPanel';
import { ReattachVideoPrompt } from '../components/ReattachVideoPrompt';
import { useStudio } from '../context/StudioContext';
import { extractAudioNatively, computeAudioEnvelope } from '../engine/audio-analyzer';
import { extractAudio16kWavWithFFmpeg } from '../engine/ffmpeg-engine';
import { detectSceneChanges } from '../engine/scene-detector';
import { trackFacesInVideo } from '../engine/face-tracker';
import {
  getWhisperModel,
  isLanguageSupportedByModel,
  runLocalTranscription,
  terminateTranscriptionWorker,
  TRANSCRIPTION_LANGUAGES,
} from '../engine/transcription';
import { detectCandidateClips } from '../engine/clip-detector';
import { captureVideoThumbnail } from '../engine/video-loader';
import { buildDefaultClipStyle } from '../storage/database';
import { sliceCuesForClip } from '../engine/subtitle-engine';
import { formatTimecode, generateId } from '../utils/format';
import type { AnalysisConfig, GeneratedClip, TranscriptCue } from '../types';

export function AnalysisPage() {
  const {
    activeProject,
    sourceFile,
    sourceUrl,
    settings,
    modelStatuses,
    updateActiveProject,
    navigate,
    addToast,
  } = useStudio();

  const [config, setConfig] = useState<AnalysisConfig>(
    () =>
      activeProject?.analysisConfig ?? {
        targetDuration: settings.defaultClipDuration,
        minDuration: 15,
        maxDuration: 45,
        language: 'auto',
        enableFaceDetection: true,
        maxClips: settings.lowMemoryMode ? 4 : 6,
      }
  );
  const [showModels, setShowModels] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusStep, setStatusStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [faceWarning, setFaceWarning] = useState<string | null>(null);
  const [skipTranscription, setSkipTranscription] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  if (!activeProject || !activeProject.videoMeta || !sourceFile || !sourceUrl) {
    return (
      <StudioLayout title="AI Analysis" subtitle="Local audio, speech, scene, and face analysis">
        <ReattachVideoPrompt />
      </StudioLayout>
    );
  }

  const videoMeta = activeProject.videoMeta;
  const selectedModel = getWhisperModel(settings.selectedWhisperModel);
  const modelStatus = modelStatuses[selectedModel.id];
  const isModelCached = Boolean(modelStatus?.downloaded);
  const langSupported = isLanguageSupportedByModel(config.language, selectedModel);
  const exceedsDurationLimit = videoMeta.duration > settings.maxVideoDurationMin * 60;

  const handleRunAnalysis = async () => {
    setError(null);
    setFaceWarning(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setProgress(4);

    try {
      // 1. Audio Extraction & Energy/Silence Analysis
      let samples16k: Float32Array | null = null;
      let audioWindows: ReturnType<typeof computeAudioEnvelope>['windows'] = [];
      let hasAudio = videoMeta.hasAudio;

      if (hasAudio) {
        setStatusStep('Extracting 16 kHz mono audio and RMS activity…');
        try {
          const extracted = await extractAudioNatively(sourceFile, (p) =>
            setProgress(Math.round(4 + p * 0.16))
          );
          samples16k = extracted.samples16k;
          audioWindows = extracted.windows;
          hasAudio = extracted.hasAudio;
        } catch {
          // Fallback to FFmpeg.wasm for MKV / exotic containers
          setStatusStep('Decoding audio via FFmpeg.wasm fallback…');
          try {
            samples16k = await extractAudio16kWavWithFFmpeg(sourceFile);
            const env = computeAudioEnvelope(samples16k, 16000, 0.5);
            audioWindows = env.windows;
            hasAudio = env.hasAudio;
          } catch {
            hasAudio = false;
          }
        }
      }

      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      setProgress(24);

      // 2. Local Speech Recognition (Whisper WASM)
      let transcript: TranscriptCue[] = activeProject.transcript;
      if (hasAudio && samples16k && !skipTranscription) {
        if (!isModelCached) {
          throw new Error(
            `Speech model "${selectedModel.name}" is not downloaded yet. Download it in the Model Manager above, or enable "Analyze audio/scenes only (skip speech model)".`
          );
        }
        if (!langSupported) {
          throw new Error(
            `Selected model "${selectedModel.name}" only supports English. Switch to a Multilingual Whisper model or set Language to English.`
          );
        }

        setStatusStep(`Transcribing speech locally with ${selectedModel.name}…`);
        transcript = await runLocalTranscription({
          samples16k,
          duration: videoMeta.duration,
          model: selectedModel,
          language: config.language,
          signal: controller.signal,
          onProgress: (pct, text) => {
            setProgress(Math.round(25 + pct * 0.38));
            setStatusStep(text);
          },
        });
        // Release 16k PCM buffer (and worker in lowMemoryMode) as soon as ASR finishes
        samples16k = null;
        if (settings.lowMemoryMode) {
          terminateTranscriptionWorker();
        }
      } else if (!hasAudio) {
        transcript = [];
      }

      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      setProgress(65);

      // 3. Scene-change Detection
      setStatusStep('Detecting visual scene transitions…');
      const sceneChanges = await detectSceneChanges(sourceUrl, videoMeta.duration, {
        sampleIntervalSec: settings.lowMemoryMode ? 2.0 : 1.0,
        signal: controller.signal,
        onProgress: (pct) => setProgress(Math.round(65 + pct * 0.15)),
      });

      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      setProgress(80);

      // 4. Optional MediaPipe Face Detection
      let faceKeyframes: Array<{ time: number; centerX: number; centerY: number }> = [];
      if (config.enableFaceDetection) {
        setStatusStep('Running MediaPipe face detection for smart framing…');
        const faceResult = await trackFacesInVideo(sourceUrl, 0, videoMeta.duration, {
          sampleIntervalSec: settings.lowMemoryMode ? 2.5 : 1.5,
          maxSamples: settings.lowMemoryMode ? 40 : 75,
          signal: controller.signal,
          onProgress: (pct) => setProgress(Math.round(80 + pct * 0.12)),
        });
        faceKeyframes = faceResult.keyframes;
        if (!faceResult.supported) {
          setFaceWarning(
            faceResult.error ||
              'MediaPipe face detection model could not load; fell back to Center Crop.'
          );
        } else if (faceResult.keyframes.length === 0) {
          setFaceWarning(
            'No faces were detected across sampled frames; clips defaulted to Center Crop.'
          );
        }
      }

      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      setProgress(93);
      setStatusStep('Scoring and deduplicating candidate segments…');

      // 5. Deterministic Clip Detection
      const candidates = detectCandidateClips({
        videoDuration: videoMeta.duration,
        transcript,
        audioWindows,
        sceneChanges,
        faceKeyframes,
        config,
      });

      // 6. Generate real thumbnails & clip records
      const clips: GeneratedClip[] = [];
      for (let i = 0; i < candidates.length; i++) {
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        const cand = candidates[i];
        const midpoint = (cand.startTime + cand.endTime) / 2;
        const thumb = await captureVideoThumbnail(sourceUrl, midpoint, 320);

        const clipFaceFrames = faceKeyframes.filter(
          (f) => f.time >= cand.startTime && f.time <= cand.endTime
        );

        clips.push({
          id: generateId('clip'),
          projectId: activeProject.id,
          title: cand.title,
          startTime: cand.startTime,
          endTime: cand.endTime,
          thumbnailDataUrl: thumb,
          crop: {
            mode:
              settings.defaultCropMode === 'face-focus' && clipFaceFrames.length === 0
                ? 'center'
                : settings.defaultCropMode,
            manualX: 0.5,
            manualY: 0.5,
            zoom: 1,
            backgroundColor: '#090B10',
            faceKeyframes: clipFaceFrames,
          },
          subtitleStyle: buildDefaultClipStyle(settings),
          cues: sliceCuesForClip(transcript, cand.startTime, cand.endTime, false),
          analysisMeta: cand.meta,
          exportStatus: 'not-exported',
        });
      }

      await updateActiveProject((prev) => ({
        ...prev,
        videoMeta: { ...videoMeta, hasAudio },
        transcript,
        transcriptLanguage: config.language,
        sceneChanges,
        analysisConfig: config,
        clips,
        activeClipId: clips[0]?.id ?? null,
      }));

      setProgress(100);
      setStatusStep(`Generated ${clips.length} clips.`);
      addToast({
        type: 'success',
        title: `Analysis complete (${clips.length} clips)`,
        message:
          transcript.length > 0
            ? `Transcribed ${transcript.length} speech segments.`
            : 'Analyzed using scene boundaries and audio activity.',
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusStep('Analysis cancelled by user.');
        addToast({ type: 'info', title: 'Analysis cancelled' });
      } else {
        const msg = err instanceof Error ? err.message : 'Analysis pipeline failed.';
        setError(msg);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  return (
    <StudioLayout
      title="AI Video Analysis"
      subtitle={`Source: ${videoMeta.fileName} · ${formatTimecode(videoMeta.duration)}`}
      actions={
        activeProject.clips.length > 0 && (
          <button
            type="button"
            onClick={() => navigate('clips')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#24D6A5] text-[#090B10] hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <span>View {activeProject.clips.length} Clips</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        )
      }
    >
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Speech Model Readiness & Inline Model Manager */}
        <div className="cf-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-base">
                Local Speech Model: {selectedModel.name}
              </h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5">
                {isModelCached
                  ? `Cached locally (${selectedModel.sizeLabel}) · Ready for offline transcription`
                  : `Not downloaded (${selectedModel.sizeLabel}) · Download on demand or run scene/audio-only analysis`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowModels((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors"
            >
              <span>{showModels ? 'Hide Model Manager' : 'Manage Models'}</span>
              {showModels ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {showModels && <ModelManagerPanel />}
        </div>

        {/* Analysis Configuration */}
        <div className="cf-surface rounded-2xl p-5 space-y-5">
          <h2 className="font-display font-semibold text-base">Segmentation &amp; Scoring Parameters</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="clip-dur-preset" className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]">
                Target Clip Duration
              </label>
              <select
                id="clip-dur-preset"
                value={config.targetDuration}
                onChange={(e) => {
                  const val = e.target.value === 'custom' ? 'custom' : Number(e.target.value);
                  setConfig((prev) => ({
                    ...prev,
                    targetDuration: val as AnalysisConfig['targetDuration'],
                    minDuration: typeof val === 'number' ? Math.max(8, Math.round(val * 0.65)) : prev.minDuration,
                    maxDuration: typeof val === 'number' ? Math.round(val * 1.25) : prev.maxDuration,
                  }));
                }}
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value={15}>15 seconds</option>
                <option value={30}>30 seconds</option>
                <option value={45}>45 seconds</option>
                <option value={60}>60 seconds</option>
                <option value={90}>90 seconds</option>
                <option value="custom">Custom range</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="analysis-lang" className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]">
                Spoken Language
              </label>
              <select
                id="analysis-lang"
                value={config.language}
                onChange={(e) => setConfig((prev) => ({ ...prev, language: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                {TRANSCRIPTION_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="max-clips" className="block text-xs font-medium text-[#525D73] dark:text-[#929BAD]">
                Max Clips to Generate
              </label>
              <input
                id="max-clips"
                type="number"
                min={1}
                max={15}
                value={config.maxClips}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    maxClips: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                  }))
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] font-mono tabular-nums"
              />
            </div>

            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enableFaceDetection}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, enableFaceDetection: e.target.checked }))
                  }
                  className="rounded accent-[#7965FF]"
                />
                <span>MediaPipe Face Detection</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipTranscription}
                  onChange={(e) => setSkipTranscription(e.target.checked)}
                  className="rounded accent-[#7965FF]"
                />
                <span>Audio/Scene-only (skip Whisper)</span>
              </label>
            </div>
          </div>

          {config.targetDuration === 'custom' && (
            <div className="grid grid-cols-2 gap-4 max-w-md pt-1">
              <div className="space-y-1">
                <label htmlFor="min-dur" className="block text-xs text-[#929BAD]">
                  Min Duration (sec)
                </label>
                <input
                  id="min-dur"
                  type="number"
                  min={5}
                  max={180}
                  value={config.minDuration}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, minDuration: Math.max(5, Number(e.target.value) || 5) }))
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="max-dur" className="block text-xs text-[#929BAD]">
                  Max Duration (sec)
                </label>
                <input
                  id="max-dur"
                  type="number"
                  min={8}
                  max={240}
                  value={config.maxDuration}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, maxDuration: Math.max(8, Number(e.target.value) || 8) }))
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] font-mono tabular-nums"
                />
              </div>
            </div>
          )}

          {!skipTranscription && !langSupported && (
            <div className="rounded-lg p-3 bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              {selectedModel.name} only supports English. Select a Multilingual Whisper model in the Model Manager to transcribe {config.language.toUpperCase()} or auto-detect languages.
            </div>
          )}

          {exceedsDurationLimit && (
            <div className="rounded-lg p-3 bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              Video duration ({formatTimecode(videoMeta.duration)}) exceeds your configured {settings.maxVideoDurationMin}-minute recommendation. Processing runs sequentially on your device and may take extra time.
            </div>
          )}

          {faceWarning && (
            <div className="rounded-lg p-3 bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{faceWarning}</span>
            </div>
          )}

          {running && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#F5F7FF] font-medium">{statusStep}</span>
                <span className="font-mono tabular-nums text-[#24D6A5]">{progress}%</span>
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
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/10 dark:border-white/[0.06]">
            <p className="text-xs text-[#525D73] dark:text-[#929BAD]">
              Heuristic scores estimate speech continuity, audio energy, and scene alignment—not guaranteed social virality.
            </p>

            <div className="flex items-center gap-2">
              {running ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 transition-colors"
                >
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  Cancel Analysis
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRunAnalysis}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Run Local Analysis</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Transcript & Scene Summary */}
        {(activeProject.transcript.length > 0 || activeProject.clips.length > 0) && (
          <div className="cf-surface rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-[#24D6A5]" aria-hidden="true" />
                <h2 className="font-display font-semibold text-base">
                  Analysis Output ({activeProject.clips.length} clips · {activeProject.transcript.length} transcript segments · {activeProject.sceneChanges.length} scene cuts)
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('subtitles')}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12]"
                >
                  Edit Transcript
                </button>
                <button
                  type="button"
                  onClick={() => navigate('clips')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5]"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Open Generated Clips
                </button>
              </div>
            </div>

            {activeProject.transcript.length > 0 && (
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {activeProject.transcript.map((cue) => (
                  <div
                    key={cue.id}
                    className="flex items-start gap-3 text-xs py-1.5 border-b border-black/5 dark:border-white/[0.05]"
                  >
                    <span className="font-mono tabular-nums text-[#7965FF] shrink-0">
                      {formatTimecode(cue.start, true)}
                    </span>
                    <span className="text-[#111625] dark:text-[#F5F7FF]">{cue.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </StudioLayout>
  );
}
