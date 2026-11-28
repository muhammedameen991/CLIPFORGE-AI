import type { VideoMetadata } from '../types';

const ALLOWED_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'mkv', 'm4v']);

export interface VideoValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
}

export function validateVideoFile(
  file: File,
  maxImportSizeMb = 4096
): VideoValidationResult {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isVideoMime = file.type.startsWith('video/') || file.type === 'application/octet-stream' || file.type === '';

  if (!ALLOWED_EXTENSIONS.has(ext) && !file.type.startsWith('video/')) {
    return {
      valid: false,
      error: `Unsupported file format "${file.name}". Please choose an MP4, MOV, WebM, or MKV video.`,
    };
  }

  if (!isVideoMime && !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported MIME type "${file.type}".`,
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected video file is empty (0 bytes).' };
  }

  const maxBytes = Math.min(4096, Math.max(50, maxImportSizeMb)) * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `File exceeds your configured import limit (${maxImportSizeMb} MB). Adjust this limit in Settings if your device has enough RAM.`,
    };
  }

  let warning: string | undefined;
  if (ext === 'mkv') {
    warning =
      'MKV playback support varies by browser. If direct preview fails, FreeClipMaker can extract audio or remux via local FFmpeg.wasm.';
  } else if (file.size > 600 * 1024 * 1024) {
    warning =
      'Large video file (>600 MB). Consider enabling Low-Memory Mode in Settings for smoother performance on 8 GB RAM systems.';
  }

  return { valid: true, warning };
}

export async function probeVideoMetadata(
  file: File | Blob,
  fileName: string,
  sourceType: 'upload' | 'recording' | 'url' | 'embed-capture',
  extras?: { sourceUrl?: string; embedProvider?: string; opfsFileName?: string }
): Promise<{ metadata: VideoMetadata; objectUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error('Timed out while reading video metadata. The file may be corrupted or use an unsupported codec.'));
      }, 15000);

      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(
          new Error(
            'This browser could not natively decode the video container or codec (e.g., HEVC/H.265 or MKV). Try MP4 (H.264) or WebM.'
          )
        );
      };
      video.src = objectUrl;
    });

    let duration = video.duration;
    // Some MediaRecorder WebM files report Infinity duration initially; seek briefly to resolve
    if (!Number.isFinite(duration) || duration === 0) {
      video.currentTime = 1e10;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => resolve(), 1500);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
      });
      duration = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = 0;
    }

    // Check audio presence via mozHasAudio / webkitAudioDecodedByteCount / audioTracks
    const anyVid = video as unknown as {
      mozHasAudio?: boolean;
      webkitAudioDecodedByteCount?: number;
      audioTracks?: { length: number };
    };
    let hasAudio = true;
    if (typeof anyVid.mozHasAudio === 'boolean') {
      hasAudio = anyVid.mozHasAudio;
    } else if (anyVid.audioTracks && typeof anyVid.audioTracks.length === 'number') {
      hasAudio = anyVid.audioTracks.length > 0;
    }

    const metadata: VideoMetadata = {
      fileName,
      fileSize: file.size,
      mimeType: file.type || 'video/mp4',
      duration: Number.isFinite(duration) ? duration : 0,
      width: video.videoWidth || 1280,
      height: video.videoHeight || 720,
      fps: null,
      hasAudio,
      sourceType,
      sourceUrl: extras?.sourceUrl,
      embedProvider: extras?.embedProvider,
      opfsFileName: extras?.opfsFileName,
      decodableInBrowser: true,
    };

    return { metadata, objectUrl };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Captures a real JPEG thumbnail data URL from a video object URL at `timeSeconds`.
 */
export async function captureVideoThumbnail(
  objectUrl: string,
  timeSeconds: number,
  maxWidth = 360
): Promise<string | null> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Thumbnail timeout')), 8000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Thumbnail load failed'));
      };
      video.src = objectUrl;
    });

    const target = Math.max(0, Math.min(timeSeconds, Math.max(0, (video.duration || 1) - 0.1)));
    if (target > 0.05) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(() => resolve(), 2500);
        video.onseeked = () => {
          window.clearTimeout(t);
          resolve();
        };
        video.currentTime = target;
      });
    }

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, maxWidth / vw);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(vw * scale));
    canvas.height = Math.max(2, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}
