import type {
  ModelCacheStatus,
  TranscriptCue,
  TranscriptWord,
  WhisperModelInfo,
} from '../types';
import { generateId } from '../utils/format';

export const WHISPER_MODELS: WhisperModelInfo[] = [
  {
    id: 'whisper-tiny-en',
    name: 'Whisper Tiny (English)',
    hfModelId: 'onnx-community/whisper-tiny.en',
    sizeLabel: '~42 MB',
    sizeBytesApprox: 42 * 1024 * 1024,
    description: 'Fastest local English transcription. Ideal for 8 GB RAM laptops and low-memory mode.',
    multilingual: false,
    recommendedForLowMemory: true,
    license: 'MIT (OpenAI Whisper / ONNX Community)',
  },
  {
    id: 'whisper-tiny-multi',
    name: 'Whisper Tiny (Multilingual)',
    hfModelId: 'onnx-community/whisper-tiny',
    sizeLabel: '~55 MB',
    sizeBytesApprox: 55 * 1024 * 1024,
    description: 'Lightweight multilingual model supporting English, Malayalam, Hindi, Arabic, Tamil, and 90+ languages.',
    multilingual: true,
    recommendedForLowMemory: true,
    license: 'MIT (OpenAI Whisper / ONNX Community)',
  },
  {
    id: 'whisper-base-multi',
    name: 'Whisper Base (Multilingual)',
    hfModelId: 'onnx-community/whisper-base',
    sizeLabel: '~95 MB',
    sizeBytesApprox: 95 * 1024 * 1024,
    description: 'Balanced accuracy and speed across multilingual speech. Recommended for standard desktop systems.',
    multilingual: true,
    recommendedForLowMemory: false,
    license: 'MIT (OpenAI Whisper / ONNX Community)',
  },
  {
    id: 'whisper-small-multi',
    name: 'Whisper Small (Multilingual)',
    hfModelId: 'onnx-community/whisper-small',
    sizeLabel: '~260 MB',
    sizeBytesApprox: 260 * 1024 * 1024,
    description: 'Higher transcription accuracy for nuanced accents and regional languages; requires more RAM.',
    multilingual: true,
    recommendedForLowMemory: false,
    license: 'MIT (OpenAI Whisper / ONNX Community)',
  },
];

export interface SupportedLanguageOption {
  code: string;
  label: string;
  requiresMultilingual: boolean;
}

export const TRANSCRIPTION_LANGUAGES: SupportedLanguageOption[] = [
  { code: 'auto', label: 'Auto-detect (Multilingual model)', requiresMultilingual: true },
  { code: 'en', label: 'English', requiresMultilingual: false },
  { code: 'ml', label: 'Malayalam (മലയാളം)', requiresMultilingual: true },
  { code: 'hi', label: 'Hindi (हिन्दी)', requiresMultilingual: true },
  { code: 'ar', label: 'Arabic (العربية)', requiresMultilingual: true },
  { code: 'ta', label: 'Tamil (தமிழ்)', requiresMultilingual: true },
  { code: 'es', label: 'Spanish', requiresMultilingual: true },
  { code: 'fr', label: 'French', requiresMultilingual: true },
  { code: 'de', label: 'German', requiresMultilingual: true },
  { code: 'ja', label: 'Japanese', requiresMultilingual: true },
];

export function getWhisperModel(id: string): WhisperModelInfo {
  return WHISPER_MODELS.find((m) => m.id === id) || WHISPER_MODELS[0];
}

export function isLanguageSupportedByModel(langCode: string, model: WhisperModelInfo): boolean {
  if (langCode === 'en') return true;
  return model.multilingual;
}

/**
 * Checks Cache API ('transformers-cache') for cached ONNX model weights matching a model ID.
 */
export async function inspectModelCacheStatus(model: WhisperModelInfo): Promise<ModelCacheStatus> {
  const base: ModelCacheStatus = {
    modelId: model.id,
    downloaded: false,
    downloading: false,
    progress: 0,
    statusText: 'Not downloaded',
    cachedBytes: 0,
    error: null,
  };

  if (typeof caches === 'undefined') {
    return base;
  }

  try {
    const cacheNames = await caches.keys();
    let matchedBytes = 0;
    let matchedCount = 0;
    const token = model.hfModelId.split('/')[1] || model.hfModelId;

    for (const name of cacheNames) {
      if (!name.includes('transformers')) continue;
      const cache = await caches.open(name);
      const keys = await cache.keys();
      for (const req of keys) {
        if (req.url.includes(token)) {
          matchedCount++;
          const res = await cache.match(req);
          const len = Number(res?.headers.get('content-length') || 0);
          if (len > 0) matchedBytes += len;
        }
      }
    }

    if (matchedCount >= 3) {
      return {
        ...base,
        downloaded: true,
        progress: 100,
        statusText: 'Cached locally in browser',
        cachedBytes: matchedBytes > 0 ? matchedBytes : model.sizeBytesApprox,
      };
    }
    return base;
  } catch {
    return base;
  }
}

export async function deleteModelFromCache(model: WhisperModelInfo): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cacheNames = await caches.keys();
  const token = model.hfModelId.split('/')[1] || model.hfModelId;

  for (const name of cacheNames) {
    if (!name.includes('transformers')) continue;
    const cache = await caches.open(name);
    const keys = await cache.keys();
    for (const req of keys) {
      if (req.url.includes(token)) {
        await cache.delete(req);
      }
    }
  }
}

let activeWorker: Worker | null = null;

function getOrCreateWorker(): Worker {
  if (!activeWorker) {
    activeWorker = new Worker(
      new URL('../workers/transcription-worker.ts', import.meta.url),
      { type: 'module' }
    );
  }
  return activeWorker;
}

export function terminateTranscriptionWorker(): void {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
}

export async function downloadWhisperModel(
  model: WhisperModelInfo,
  onProgress?: (pct: number, statusText: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const worker = getOrCreateWorker();
  const requestId = generateId('dl');

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      terminateTranscriptionWorker();
      cleanup();
      reject(new DOMException('Model download cancelled', 'AbortError'));
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.requestId !== requestId) return;

      if (data.type === 'progress') {
        onProgress?.(data.progress ?? 0, data.statusText ?? 'Downloading…');
      } else if (data.type === 'download-complete') {
        cleanup();
        onProgress?.(100, 'Downloaded');
        resolve();
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.error || 'Model download failed.'));
      }
    };

    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }

    signal?.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('message', onMessage);
    worker.postMessage({
      type: 'download',
      requestId,
      hfModelId: model.hfModelId,
    });
  });
}

/**
 * Converts Whisper output chunks (word-level or sentence-level) into clean TranscriptCue[]
 * grouped into readable subtitle phrases (up to ~7 words or punctuation boundaries).
 */
export function normalizeWhisperChunksToCues(
  output: {
    text?: string;
    chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>;
  },
  audioDuration: number
): TranscriptCue[] {
  const chunks = output.chunks ?? [];
  if (chunks.length === 0) {
    const raw = (output.text || '').trim();
    if (!raw) return [];
    return [
      {
        id: generateId('cue'),
        start: 0,
        end: Math.max(1, Number(audioDuration.toFixed(2))),
        text: raw,
      },
    ];
  }

  // Detect whether chunks are word-level (avg <= 1.6 words per chunk) or sentence-level
  const avgWords =
    chunks.reduce((sum, c) => sum + c.text.trim().split(/\s+/).filter(Boolean).length, 0) /
    chunks.length;

  if (avgWords > 2.2) {
    // Already sentence/phrase chunks
    return chunks
      .map((c) => {
        const text = c.text.trim();
        const start = Math.max(0, c.timestamp?.[0] ?? 0);
        const end = Math.max(start + 0.4, c.timestamp?.[1] ?? Math.min(audioDuration, start + 3));
        return {
          id: generateId('cue'),
          start: Number(start.toFixed(2)),
          end: Number(end.toFixed(2)),
          text,
        };
      })
      .filter((c) => c.text.length > 0);
  }

  // Group word chunks into natural subtitle cues with preserved word timestamps
  const cues: TranscriptCue[] = [];
  let bucket: TranscriptWord[] = [];

  const flushBucket = () => {
    if (bucket.length === 0) return;
    const text = bucket.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
    if (text) {
      cues.push({
        id: generateId('cue'),
        start: bucket[0].start,
        end: bucket[bucket.length - 1].end,
        text,
        words: [...bucket],
      });
    }
    bucket = [];
  };

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const wordText = ch.text.trim();
    if (!wordText) continue;

    const start = Math.max(0, ch.timestamp?.[0] ?? (bucket[bucket.length - 1]?.end ?? 0));
    const fallbackEnd = start + 0.35;
    const end = Math.max(start + 0.08, ch.timestamp?.[1] ?? fallbackEnd);

    const prevWord = bucket[bucket.length - 1];
    const pauseGap = prevWord ? start - prevWord.end : 0;

    if (bucket.length > 0 && (pauseGap > 0.7 || bucket.length >= 8)) {
      flushBucket();
    }

    bucket.push({
      text: wordText,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
    });

    if (/[.!?]$/.test(wordText) && bucket.length >= 3) {
      flushBucket();
    }
  }
  flushBucket();

  return cues;
}

export async function runLocalTranscription(params: {
  samples16k: Float32Array;
  duration: number;
  model: WhisperModelInfo;
  language: string;
  signal?: AbortSignal;
  onProgress?: (pct: number, statusText: string) => void;
}): Promise<TranscriptCue[]> {
  const { samples16k, duration, model, language, signal, onProgress } = params;
  const worker = getOrCreateWorker();
  const requestId = generateId('asr');

  return new Promise<TranscriptCue[]>((resolve, reject) => {
    const onAbort = () => {
      terminateTranscriptionWorker();
      cleanup();
      reject(new DOMException('Transcription cancelled', 'AbortError'));
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.requestId !== requestId) return;

      if (data.type === 'progress') {
        onProgress?.(data.progress ?? 0, data.statusText ?? 'Transcribing…');
      } else if (data.type === 'transcribe-complete') {
        cleanup();
        const cues = normalizeWhisperChunksToCues(data.output || {}, duration);
        onProgress?.(100, `Transcribed ${cues.length} caption segments`);
        resolve(cues);
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.error || 'Transcription failed.'));
      }
    };

    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }

    signal?.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('message', onMessage);
    worker.postMessage({
      type: 'transcribe',
      requestId,
      hfModelId: model.hfModelId,
      audio: samples16k,
      language,
      multilingual: model.multilingual,
    });
  });
}
