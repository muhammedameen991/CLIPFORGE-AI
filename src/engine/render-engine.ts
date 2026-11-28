import JSZip from 'jszip';
import type {
  ExportConfig,
  GeneratedClip,
  RenderQuality,
  VideoMetadata,
} from '../types';
import { sanitizeFilename } from '../utils/format';
import {
  computeSourceCropRect,
  getOutputDimensions,
  renderVideoFrameWithCrop,
} from './crop-engine';
import { loadFFmpeg, mountOrWriteInput, terminateFFmpeg } from './ffmpeg-engine';
import { cuesToSrt, cuesToVtt, renderSubtitleOverlay, sliceCuesForClip } from './subtitle-engine';

export interface RenderProgress {
  stage: 'preparing' | 'compositing' | 'encoding' | 'packaging' | 'done';
  percent: number;
  message: string;
}

export interface RenderedClipOutput {
  clipId: string;
  videoBlob: Blob;
  filename: string;
  srtText?: string;
  vttText?: string;
  engineUsed: 'ffmpeg-direct' | 'ffmpeg-composited' | 'mediarecorder-fallback';
}

function getFpsForQuality(quality: RenderQuality, lowMemoryMode: boolean): number {
  if (lowMemoryMode) {
    return quality === 'high' ? 20 : 12;
  }
  switch (quality) {
    case 'draft':
      return 12;
    case 'standard':
      return 20;
    case 'high':
      return 30;
  }
}

function getCrfForQuality(quality: RenderQuality): string {
  switch (quality) {
    case 'draft':
      return '29';
    case 'standard':
      return '24';
    case 'high':
      return '19';
  }
}

function getX264Preset(quality: RenderQuality): string {
  switch (quality) {
    case 'draft':
      return 'ultrafast';
    case 'standard':
      return 'ultrafast';
    case 'high':
      return 'veryfast';
  }
}

/**
 * Checks whether a clip can use the ultra-fast direct FFmpeg filtergraph
 * without Canvas frame-by-frame compositing.
 */
function canUseDirectFFmpeg(clip: GeneratedClip, config: ExportConfig): boolean {
  if (config.burnSubtitles && clip.cues.length > 0) return false;
  if (clip.crop.mode === 'face-focus' || clip.crop.mode === 'fit-blur' || clip.crop.mode === 'fit-solid' || clip.crop.mode === 'split') {
    return false;
  }
  return true;
}

/**
 * Renders a clip using Canvas frame compositing + FFmpeg.wasm H.264/AAC encoding,
 * OR direct FFmpeg.wasm crop/trim, with a genuine browser MediaRecorder fallback
 * if FFmpeg.wasm cannot load (e.g., offline environment).
 */
export async function renderClip(params: {
  clip: GeneratedClip;
  sourceFile: File | Blob;
  sourceUrl: string;
  videoMeta: VideoMetadata;
  exportConfig: ExportConfig;
  lowMemoryMode: boolean;
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
}): Promise<RenderedClipOutput> {
  const {
    clip,
    sourceFile,
    sourceUrl,
    videoMeta,
    exportConfig,
    lowMemoryMode,
    signal,
    onProgress,
  } = params;

  const duration = Math.max(0.5, clip.endTime - clip.startTime);
  const { width: rawW, height: rawH } = getOutputDimensions(
    exportConfig.aspectRatio,
    lowMemoryMode && exportConfig.resolution === '1080p' ? '720p' : exportConfig.resolution,
    videoMeta.width,
    videoMeta.height
  );
  // H.264 requires even dimensions
  const outW = Math.max(2, Math.round(rawW / 2) * 2);
  const outH = Math.max(2, Math.round(rawH / 2) * 2);

  const safeTitle = sanitizeFilename(`${exportConfig.filenamePrefix}_${clip.title}`);
  const ext = exportConfig.format === 'webm' ? 'webm' : 'mp4';
  const filename = `${safeTitle}.${ext}`;

  const clipCuesRelative = sliceCuesForClip(clip.cues, clip.startTime, clip.endTime, true);
  const srtText = exportConfig.exportSrt
    ? cuesToSrt(clipCuesRelative, clip.subtitleStyle.maxCharsPerLine)
    : undefined;
  const vttText = exportConfig.exportVtt
    ? cuesToVtt(clipCuesRelative, clip.subtitleStyle.maxCharsPerLine)
    : undefined;

  if (signal?.aborted) {
    throw new DOMException('Render cancelled', 'AbortError');
  }

  onProgress?.({ stage: 'preparing', percent: 4, message: 'Loading local rendering engine…' });

  const onAbort = () => {
    terminateFFmpeg();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  // Attempt FFmpeg.wasm pipeline first
  try {
    const ffmpeg = await loadFFmpeg();
    if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');

    if (canUseDirectFFmpeg(clip, exportConfig)) {
      return await renderWithDirectFFmpeg({
        ffmpeg,
        clip,
        sourceFile,
        videoMeta,
        exportConfig,
        outW,
        outH,
        duration,
        filename,
        srtText,
        vttText,
        signal,
        onProgress,
      });
    }

    return await renderWithCompositedFFmpeg({
      ffmpeg,
      clip,
      sourceFile,
      sourceUrl,
      videoMeta,
      exportConfig,
      outW,
      outH,
      duration,
      filename,
      srtText,
      vttText,
      lowMemoryMode,
      signal,
      onProgress,
    });
  } catch (ffmpegErr) {
    if (signal?.aborted || (ffmpegErr instanceof DOMException && ffmpegErr.name === 'AbortError')) {
      throw new DOMException('Render cancelled', 'AbortError');
    }
    // Fallback to native browser Canvas + MediaRecorder if FFmpeg WASM fails to load/encode
    onProgress?.({
      stage: 'preparing',
      percent: 10,
      message: 'FFmpeg.wasm unavailable; switching to native MediaRecorder pipeline…',
    });

    return await renderWithMediaRecorderFallback({
      clip,
      sourceUrl,
      videoMeta,
      exportConfig,
      outW,
      outH,
      duration,
      safeTitle,
      srtText,
      vttText,
      lowMemoryMode,
      signal,
      onProgress,
    });
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

async function renderWithDirectFFmpeg(opts: {
  ffmpeg: Awaited<ReturnType<typeof loadFFmpeg>>;
  clip: GeneratedClip;
  sourceFile: File | Blob;
  videoMeta: VideoMetadata;
  exportConfig: ExportConfig;
  outW: number;
  outH: number;
  duration: number;
  filename: string;
  srtText?: string;
  vttText?: string;
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
}): Promise<RenderedClipOutput> {
  const {
    ffmpeg,
    clip,
    sourceFile,
    videoMeta,
    exportConfig,
    outW,
    outH,
    duration,
    filename,
    srtText,
    vttText,
    signal,
    onProgress,
  } = opts;

  const { inputPath, cleanup } = await mountOrWriteInput(ffmpeg, sourceFile, videoMeta.fileName);
  const outPath = `out_${Date.now()}.${exportConfig.format}`;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.min(96, Math.max(12, Math.round(12 + progress * 84)));
    onProgress?.({ stage: 'encoding', percent: pct, message: `Encoding ${exportConfig.format.toUpperCase()} (${pct}%)…` });
  };
  ffmpeg.on('progress', progressHandler);

  try {
    const anchorX = clip.crop.mode === 'manual' ? clip.crop.manualX : 0.5;
    const anchorY = clip.crop.mode === 'manual' ? clip.crop.manualY : 0.5;
    const rect = computeSourceCropRect(
      videoMeta.width,
      videoMeta.height,
      exportConfig.aspectRatio,
      anchorX,
      anchorY,
      clip.crop.zoom
    );

    const vf = `crop=${rect.sw}:${rect.sh}:${rect.sx}:${rect.sy},scale=${outW}:${outH}`;
    const args: string[] = [
      '-ss',
      clip.startTime.toFixed(3),
      '-i',
      inputPath,
      '-t',
      duration.toFixed(3),
      '-vf',
      vf,
    ];

    if (exportConfig.format === 'webm') {
      args.push('-c:v', 'libvpx', '-b:v', exportConfig.quality === 'high' ? '2M' : '1M');
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        getX264Preset(exportConfig.quality),
        '-tune',
        'zerolatency',
        '-crf',
        getCrfForQuality(exportConfig.quality),
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart'
      );
    }

    const vol = clip.audioVolume ?? 1;
    if (exportConfig.includeAudio && videoMeta.hasAudio && vol > 0.01) {
      if (Math.abs(vol - 1) > 0.02) {
        args.push('-af', `volume=${vol.toFixed(2)}`);
      }
      args.push('-c:a', exportConfig.format === 'webm' ? 'libvorbis' : 'aac', '-b:a', '128k');
    } else {
      args.push('-an');
    }

    args.push('-y', outPath);

    if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
    onProgress?.({ stage: 'encoding', percent: 15, message: 'Running FFmpeg.wasm trim & crop…' });

    const code = await ffmpeg.exec(args);
    if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
    if (code !== 0) {
      throw new Error(`FFmpeg exited with code ${code}`);
    }

    const bytes = await ffmpeg.readFile(outPath);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new Error('FFmpeg produced an empty output file.');
    }

    const mime = exportConfig.format === 'webm' ? 'video/webm' : 'video/mp4';
    const videoBlob = new Blob([new Uint8Array(bytes)], { type: mime });
    if (videoBlob.size === 0) {
      throw new Error('Validated output Blob is empty.');
    }

    onProgress?.({ stage: 'done', percent: 100, message: 'Export complete.' });
    return {
      clipId: clip.id,
      videoBlob,
      filename,
      srtText,
      vttText,
      engineUsed: 'ffmpeg-direct',
    };
  } finally {
    ffmpeg.off('progress', progressHandler);
    await cleanup();
    try {
      await ffmpeg.deleteFile(outPath);
    } catch {
      // ignore
    }
  }
}

async function renderWithCompositedFFmpeg(opts: {
  ffmpeg: Awaited<ReturnType<typeof loadFFmpeg>>;
  clip: GeneratedClip;
  sourceFile: File | Blob;
  sourceUrl: string;
  videoMeta: VideoMetadata;
  exportConfig: ExportConfig;
  outW: number;
  outH: number;
  duration: number;
  filename: string;
  srtText?: string;
  vttText?: string;
  lowMemoryMode: boolean;
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
}): Promise<RenderedClipOutput> {
  const {
    ffmpeg,
    clip,
    sourceFile,
    sourceUrl,
    videoMeta,
    exportConfig,
    outW,
    outH,
    duration,
    filename,
    srtText,
    vttText,
    lowMemoryMode,
    signal,
    onProgress,
  } = opts;

  const fps = getFpsForQuality(exportConfig.quality, lowMemoryMode);
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameDir = `frames_${Date.now()}`;
  await ffmpeg.createDir(frameDir);

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for rendering.');
  }

  const createdFramePaths: string[] = [];
  const { inputPath, cleanup } = await mountOrWriteInput(ffmpeg, sourceFile, videoMeta.fileName);
  const outPath = `comp_${Date.now()}.${exportConfig.format}`;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.min(98, Math.max(66, Math.round(66 + progress * 32)));
    onProgress?.({ stage: 'encoding', percent: pct, message: `Muxing & encoding ${exportConfig.format.toUpperCase()} (${pct}%)…` });
  };
  ffmpeg.on('progress', progressHandler);

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Timed out loading video for compositing.')), 15000);
      video.onloadeddata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode source video for frame compositing.'));
      };
      video.src = sourceUrl;
    });

    const vw = video.videoWidth || videoMeta.width;
    const vh = video.videoHeight || videoMeta.height;
    const jpegQuality = exportConfig.quality === 'high' ? 0.92 : exportConfig.quality === 'standard' ? 0.85 : 0.75;

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException('Render cancelled', 'AbortError');
      }
      const sourceTime = clip.startTime + i / fps;

      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 1500);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        video.currentTime = Math.min(sourceTime, Math.max(0, (video.duration || clip.endTime) - 0.02));
      });

      renderVideoFrameWithCrop(
        ctx,
        video,
        vw,
        vh,
        outW,
        outH,
        exportConfig.aspectRatio,
        clip.crop,
        sourceTime
      );

      if (exportConfig.burnSubtitles && clip.cues.length > 0) {
        renderSubtitleOverlay(ctx, clip.cues, clip.subtitleStyle, sourceTime, outW, outH);
      }

      const frameBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', jpegQuality)
      );
      if (!frameBlob) {
        throw new Error('Canvas frame serialization failed.');
      }
      const frameBytes = new Uint8Array(await frameBlob.arrayBuffer());
      const framePath = `${frameDir}/f_${String(i).padStart(5, '0')}.jpg`;
      await ffmpeg.writeFile(framePath, frameBytes);
      createdFramePaths.push(framePath);

      if (i % 5 === 0 || i === totalFrames - 1) {
        const pct = Math.min(64, Math.max(6, Math.round(6 + ((i + 1) / totalFrames) * 58)));
        onProgress?.({
          stage: 'compositing',
          percent: pct,
          message: `Compositing frame ${i + 1} / ${totalFrames}…`,
        });
      }
    }

    if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
    onProgress?.({ stage: 'encoding', percent: 68, message: 'Encoding video & audio stream…' });

    const args: string[] = [
      '-framerate',
      String(fps),
      '-i',
      `${frameDir}/f_%05d.jpg`,
    ];

    const vol = clip.audioVolume ?? 1;
    const useAudio = exportConfig.includeAudio && videoMeta.hasAudio && vol > 0.01;
    if (useAudio) {
      args.push('-ss', clip.startTime.toFixed(3), '-t', duration.toFixed(3), '-i', inputPath);
      args.push('-map', '0:v:0', '-map', '1:a:0?');
      if (Math.abs(vol - 1) > 0.02) {
        args.push('-af', `volume=${vol.toFixed(2)}`);
      }
    } else {
      args.push('-map', '0:v:0', '-an');
    }

    if (exportConfig.format === 'webm') {
      args.push('-c:v', 'libvpx', '-b:v', exportConfig.quality === 'high' ? '2M' : '1M');
      if (useAudio) args.push('-c:a', 'libvorbis');
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        getX264Preset(exportConfig.quality),
        '-tune',
        'zerolatency',
        '-crf',
        getCrfForQuality(exportConfig.quality),
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart'
      );
      if (useAudio) args.push('-c:a', 'aac', '-b:a', '128k');
    }

    args.push('-shortest', '-y', outPath);

    const exitCode = await ffmpeg.exec(args);
    if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
    if (exitCode !== 0) {
      throw new Error(`FFmpeg encoding failed with exit code ${exitCode}.`);
    }

    const bytes = await ffmpeg.readFile(outPath);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new Error('FFmpeg produced an empty output file.');
    }

    const mime = exportConfig.format === 'webm' ? 'video/webm' : 'video/mp4';
    const videoBlob = new Blob([new Uint8Array(bytes)], { type: mime });
    if (videoBlob.size === 0) {
      throw new Error('Validated output Blob is empty.');
    }

    onProgress?.({ stage: 'done', percent: 100, message: 'Export complete.' });
    return {
      clipId: clip.id,
      videoBlob,
      filename,
      srtText,
      vttText,
      engineUsed: 'ffmpeg-composited',
    };
  } finally {
    ffmpeg.off('progress', progressHandler);
    video.removeAttribute('src');
    video.load();
    await cleanup();
    for (const p of createdFramePaths) {
      try {
        await ffmpeg.deleteFile(p);
      } catch {
        // ignore
      }
    }
    try {
      await ffmpeg.deleteDir(frameDir);
    } catch {
      // ignore
    }
    try {
      await ffmpeg.deleteFile(outPath);
    } catch {
      // ignore
    }
  }
}

async function renderWithMediaRecorderFallback(opts: {
  clip: GeneratedClip;
  sourceUrl: string;
  videoMeta: VideoMetadata;
  exportConfig: ExportConfig;
  outW: number;
  outH: number;
  duration: number;
  safeTitle: string;
  srtText?: string;
  vttText?: string;
  lowMemoryMode: boolean;
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
}): Promise<RenderedClipOutput> {
  const {
    clip,
    sourceUrl,
    videoMeta,
    exportConfig,
    outW,
    outH,
    duration,
    safeTitle,
    srtText,
    vttText,
    lowMemoryMode,
    signal,
    onProgress,
  } = opts;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Neither FFmpeg.wasm nor MediaRecorder is available in this browser.');
  }

  const candidateTypes =
    exportConfig.format === 'mp4'
      ? ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

  const mimeType = candidateTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  if (!mimeType) {
    throw new Error('No supported MediaRecorder output format found in this browser.');
  }

  const realExt = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const filename = `${safeTitle}.${realExt}`;
  const fps = getFpsForQuality(exportConfig.quality, lowMemoryMode);

  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.muted = true;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Timeout loading video')), 15000);
    video.onloadeddata = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Failed to load video for MediaRecorder fallback.'));
    };
    video.src = sourceUrl;
  });

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: exportConfig.quality === 'high' ? 4_000_000 : 2_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0) reject(new Error('MediaRecorder produced an empty file.'));
      else resolve(blob);
    };
    recorder.onerror = () => reject(new Error('MediaRecorder encoding error.'));
  });

  video.currentTime = clip.startTime;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });

  recorder.start(250);
  await video.play();

  let rafId = 0;
  const vw = video.videoWidth || videoMeta.width;
  const vh = video.videoHeight || videoMeta.height;

  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) {
          reject(new DOMException('Render cancelled', 'AbortError'));
          return;
        }
        const curr = video.currentTime;
        renderVideoFrameWithCrop(
          ctx,
          video,
          vw,
          vh,
          outW,
          outH,
          exportConfig.aspectRatio,
          clip.crop,
          curr
        );
        if (exportConfig.burnSubtitles && clip.cues.length > 0) {
          renderSubtitleOverlay(ctx, clip.cues, clip.subtitleStyle, curr, outW, outH);
        }

        const pct = Math.min(95, Math.max(12, Math.round(12 + ((curr - clip.startTime) / duration) * 83)));
        onProgress?.({ stage: 'encoding', percent: pct, message: `Recording frame stream (${pct}%)…` });

        if (curr >= clip.endTime || video.ended) {
          resolve();
          return;
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    });
  } finally {
    window.cancelAnimationFrame(rafId);
    video.pause();
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    stream.getTracks().forEach((t) => t.stop());
    video.removeAttribute('src');
    video.load();
  }

  const videoBlob = await stopPromise;
  onProgress?.({ stage: 'done', percent: 100, message: 'Export complete.' });
  return {
    clipId: clip.id,
    videoBlob,
    filename,
    srtText,
    vttText,
    engineUsed: 'mediarecorder-fallback',
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function packageOutputsAsZip(
  outputs: RenderedClipOutput[],
  zipName: string,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  for (const out of outputs) {
    zip.file(out.filename, out.videoBlob);
    const stem = out.filename.replace(/\.[^.]+$/, '');
    if (out.srtText) zip.file(`${stem}.srt`, out.srtText);
    if (out.vttText) zip.file(`${stem}.vtt`, out.vttText);
  }
  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' },
    (meta) => onProgress?.(Math.round(meta.percent))
  );
  if (blob.size === 0) {
    throw new Error('Generated ZIP archive is empty.');
  }
  triggerBlobDownload(blob, sanitizeFilename(zipName) + '.zip');
  return blob;
}
