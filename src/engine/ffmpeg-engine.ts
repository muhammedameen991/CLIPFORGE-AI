import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoading: Promise<FFmpeg> | null = null;

const FFMPEG_CORE_BASE = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';

export async function loadFFmpeg(onLog?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (ffmpegLoading) {
    return ffmpegLoading;
  }

  ffmpegLoading = (async () => {
    const ffmpeg = new FFmpeg();
    if (onLog) {
      ffmpeg.on('log', ({ message }) => onLog(message));
    }
    const coreURL = await toBlobURL(`${FFMPEG_CORE_BASE}/ffmpeg-core.js`, 'text/javascript');
    const wasmURL = await toBlobURL(`${FFMPEG_CORE_BASE}/ffmpeg-core.wasm`, 'application/wasm');

    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoading;
  } catch (err) {
    ffmpegLoading = null;
    throw err;
  }
}

export function terminateFFmpeg(): void {
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // ignore
    }
    ffmpegInstance = null;
    ffmpegLoading = null;
  }
}

/**
 * Mounts a browser File via WORKERFS so FFmpeg reads chunks directly without
 * copying large files into WASM heap memory. Falls back to writeFile if needed.
 */
export async function mountOrWriteInput(
  ffmpeg: FFmpeg,
  file: File | Blob,
  filenameHint = 'input.mp4'
): Promise<{ inputPath: string; cleanup: () => Promise<void> }> {
  const safeName = filenameHint.replace(/[^a-zA-Z0-9._-]/g, '_');

  if (file instanceof File) {
    const mountDir = `/work_${Date.now()}`;
    try {
      await ffmpeg.createDir(mountDir);
      await ffmpeg.mount(FFFSType.WORKERFS, { files: [file] }, mountDir);
      return {
        inputPath: `${mountDir}/${file.name}`,
        cleanup: async () => {
          try {
            await ffmpeg.unmount(mountDir);
            await ffmpeg.deleteDir(mountDir);
          } catch {
            // ignore cleanup errors
          }
        },
      };
    } catch {
      // Fall back to direct file write if WORKERFS is unavailable
    }
  }

  const memPath = `in_${Date.now()}_${safeName}`;
  await ffmpeg.writeFile(memPath, await fetchFile(file));
  return {
    inputPath: memPath,
    cleanup: async () => {
      try {
        await ffmpeg.deleteFile(memPath);
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Fallback audio extraction using FFmpeg.wasm for containers (e.g. MKV)
 * that the browser's native AudioContext.decodeAudioData cannot decode.
 */
export async function extractAudio16kWavWithFFmpeg(file: File | Blob): Promise<Float32Array> {
  const ffmpeg = await loadFFmpeg();
  const { inputPath, cleanup } = await mountOrWriteInput(ffmpeg, file, 'audio_src.mkv');
  const outName = `audio_${Date.now()}.f32`;

  try {
    const exitCode = await ffmpeg.exec([
      '-i',
      inputPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-f',
      'f32le',
      outName,
    ]);
    if (exitCode !== 0) {
      throw new Error('FFmpeg could not decode an audio stream from this video.');
    }
    const raw = await ffmpeg.readFile(outName);
    if (!(raw instanceof Uint8Array) || raw.byteLength === 0) {
      throw new Error('No audio samples were produced.');
    }
    const aligned = new Uint8Array(raw).buffer;
    return new Float32Array(aligned);
  } finally {
    await cleanup();
    try {
      await ffmpeg.deleteFile(outName);
    } catch {
      // ignore
    }
  }
}

export async function trimCaptureWithFFmpeg(params: {
  file: File | Blob;
  startTime: number;
  endTime: number;
  lowMemoryMode: boolean;
  signal?: AbortSignal;
  onProgress?: (percent: number, message: string) => void;
}): Promise<File> {
  const { file, startTime, endTime, lowMemoryMode, signal, onProgress } = params;
  const duration = Math.max(0.5, endTime - startTime);

  if (signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  onProgress?.(8, 'Loading FFmpeg WebAssembly runtime…');
  const ffmpeg = await loadFFmpeg();
  if (signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  const { inputPath, cleanup } = await mountOrWriteInput(ffmpeg, file, 'capture_input.webm');
  const outName = `capture_trimmed_${Date.now()}.mp4`;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.min(96, Math.max(15, Math.round(15 + progress * 80)));
    onProgress?.(pct, 'Trimming & encoding MP4 locally…');
  };
  ffmpeg.on('progress', progressHandler);

  try {
    onProgress?.(14, 'Preparing local MP4 trim…');
    const args: string[] = [
      '-ss',
      startTime.toFixed(2),
      '-i',
      inputPath,
      '-t',
      duration.toFixed(2),
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      lowMemoryMode ? '27' : '23',
      '-pix_fmt',
      'yuv420p',
    ];

    if (lowMemoryMode) {
      args.push('-vf', 'scale=min(1280\\,iw):-2');
    }

    args.push('-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', outName);

    const exitCode = await ffmpeg.exec(args, undefined, { signal });
    if (signal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }
    if (exitCode !== 0) {
      throw new Error('FFmpeg exited with an error while processing this recording.');
    }

    onProgress?.(98, 'Reading processed MP4 file…');
    const raw = await ffmpeg.readFile(outName);
    if (!(raw instanceof Uint8Array) || raw.byteLength === 0) {
      throw new Error('Processed MP4 file was empty.');
    }

    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const outFile = new File([copy], `embed_capture_${Date.now()}.mp4`, {
      type: 'video/mp4',
    });
    onProgress?.(100, 'Processed MP4 ready.');
    return outFile;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/memory|oom|out of memory|allocation/i.test(msg)) {
      throw new Error(
        'Insufficient browser memory while processing with FFmpeg.wasm. Enable Low-Memory Mode in Settings or import the original WebM recording directly.'
      );
    }
    throw err instanceof Error ? err : new Error(msg);
  } finally {
    ffmpeg.off('progress', progressHandler);
    await cleanup();
    try {
      await ffmpeg.deleteFile(outName);
    } catch {
      // ignore
    }
  }
}

