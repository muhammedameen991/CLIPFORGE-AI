import { env, pipeline } from '@huggingface/transformers';

// Configure transformers.js to run locally in browser WASM and cache weights in Cache API
env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends?.onnx?.wasm) {
  // Single-threaded WASM works safely even when crossOriginIsolated is false (e.g. inside iframes)
  env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? 2 : 1;
}

type WorkerRequest =
  | {
      type: 'download';
      requestId: string;
      hfModelId: string;
    }
  | {
      type: 'transcribe';
      requestId: string;
      hfModelId: string;
      audio: Float32Array;
      language: string;
      multilingual: boolean;
    };

let cachedModelId: string | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedPipeline: any = null;

async function getAsrPipeline(hfModelId: string, requestId: string) {
  if (cachedPipeline && cachedModelId === hfModelId) {
    return cachedPipeline;
  }

  const fileProgress = new Map<string, number>();

  cachedPipeline = await pipeline('automatic-speech-recognition', hfModelId, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (info: {
      status?: string;
      file?: string;
      progress?: number;
      loaded?: number;
      total?: number;
    }) => {
      if (info.file && typeof info.progress === 'number') {
        fileProgress.set(info.file, info.progress);
        let sum = 0;
        fileProgress.forEach((v) => {
          sum += v;
        });
        const avg = Math.round(sum / Math.max(1, fileProgress.size));
        self.postMessage({
          type: 'progress',
          requestId,
          progress: Math.min(99, avg),
          statusText: `${info.status || 'Loading'} ${info.file} (${Math.round(info.progress)}%)`,
        });
      } else if (info.status) {
        self.postMessage({
          type: 'progress',
          requestId,
          progress: 5,
          statusText: info.status,
        });
      }
    },
  });
  cachedModelId = hfModelId;
  return cachedPipeline;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'download') {
    try {
      await getAsrPipeline(msg.hfModelId, msg.requestId);
      self.postMessage({
        type: 'download-complete',
        requestId: msg.requestId,
        hfModelId: msg.hfModelId,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        error: err instanceof Error ? err.message : 'Failed to download speech recognition model.',
      });
    }
    return;
  }

  if (msg.type === 'transcribe') {
    try {
      self.postMessage({
        type: 'progress',
        requestId: msg.requestId,
        progress: 10,
        statusText: 'Initializing local Whisper WASM runtime…',
      });

      const transcriber = await getAsrPipeline(msg.hfModelId, msg.requestId);

      self.postMessage({
        type: 'progress',
        requestId: msg.requestId,
        progress: 35,
        statusText: 'Running speech-to-text inference on extracted audio…',
      });

      const options: Record<string, unknown> = {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: 'word',
      };

      if (msg.multilingual) {
        options.task = 'transcribe';
        if (msg.language && msg.language !== 'auto') {
          options.language = msg.language;
        }
      }

      let output: {
        text?: string;
        chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>;
      };

      try {
        output = await transcriber(msg.audio, options);
      } catch {
        // Fallback to segment timestamps if word-level cross-attention timestamps fail on this model
        options.return_timestamps = true;
        output = await transcriber(msg.audio, options);
      }

      self.postMessage({
        type: 'transcribe-complete',
        requestId: msg.requestId,
        output,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        error: err instanceof Error ? err.message : 'Local Whisper transcription failed.',
      });
    }
  }
};
