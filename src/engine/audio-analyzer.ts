import type { AudioEnvelopeWindow } from './clip-detector';

export interface ExtractedAudioResult {
  samples16k: Float32Array;
  sampleRate: number;
  duration: number;
  hasAudio: boolean;
  windows: AudioEnvelopeWindow[];
}

/**
 * Computes 0.5s RMS energy & silence windows from mono audio samples.
 */
export function computeAudioEnvelope(
  samples: Float32Array,
  sampleRate: number,
  windowSec = 0.5
): { windows: AudioEnvelopeWindow[]; hasAudio: boolean } {
  const step = Math.max(1, Math.floor(sampleRate * windowSec));
  const windows: AudioEnvelopeWindow[] = [];
  let maxRms = 0;

  for (let offset = 0; offset < samples.length; offset += step) {
    const end = Math.min(samples.length, offset + step);
    let sumSq = 0;
    for (let i = offset; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const count = Math.max(1, end - offset);
    const rms = Math.sqrt(sumSq / count);
    if (rms > maxRms) maxRms = rms;
    windows.push({
      start: offset / sampleRate,
      end: end / sampleRate,
      rms,
      isSilence: rms < 0.012,
    });
  }

  // Adaptive silence threshold relative to overall peak
  if (maxRms > 0.02) {
    const adaptiveSilence = Math.max(0.008, maxRms * 0.14);
    for (const w of windows) {
      w.isSilence = w.rms < adaptiveSilence;
    }
  }

  return {
    windows,
    hasAudio: maxRms > 0.0015,
  };
}

/**
 * Resamples mono Float32 audio buffer to 16 kHz mono using OfflineAudioContext
 * for Whisper speech recognition.
 */
export async function resampleTo16kMono(audioBuffer: AudioBuffer): Promise<Float32Array> {
  const targetRate = 16000;
  const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * targetRate));
  const offline = new OfflineAudioContext(1, targetLength, targetRate);
  const source = offline.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

/**
 * Extracts 16 kHz mono audio and RMS activity windows natively using Web Audio API.
 * Throws if the container/codec cannot be decoded by AudioContext (caller can fall back to FFmpeg.wasm).
 */
export async function extractAudioNatively(
  file: Blob,
  onProgress?: (pct: number) => void
): Promise<ExtractedAudioResult> {
  onProgress?.(10);
  const arrayBuffer = await file.arrayBuffer();
  onProgress?.(35);

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    onProgress?.(65);
    const samples16k = await resampleTo16kMono(decoded);
    onProgress?.(88);
    const { windows, hasAudio } = computeAudioEnvelope(samples16k, 16000, 0.5);
    onProgress?.(100);
    return {
      samples16k,
      sampleRate: 16000,
      duration: decoded.duration,
      hasAudio,
      windows,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
