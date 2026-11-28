import type { VideoMetadata } from '../types';
import { createOpfsWriteSession, deleteOpfsFile } from '../storage/opfs';
import { probeVideoMetadata } from './video-loader';
import { generateId } from '../utils/format';

export const CORS_BLOCKED_MESSAGE =
  'This video host does not allow browser access. Download the video and upload it directly.';

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
  unsupportedPlatform?: string;
}

const UNSUPPORTED_PLATFORM_RULES: Array<{ name: string; hosts: string[] }> = [
  { name: 'YouTube', hosts: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'] },
  { name: 'Instagram', hosts: ['instagram.com', 'instagr.am'] },
  { name: 'TikTok', hosts: ['tiktok.com'] },
  { name: 'Facebook', hosts: ['facebook.com', 'fb.watch', 'fb.com'] },
  { name: 'X (Twitter)', hosts: ['twitter.com', 'x.com', 't.co'] },
  { name: 'Vimeo', hosts: ['vimeo.com'] },
  { name: 'Twitch', hosts: ['twitch.tv'] },
  { name: 'Reddit', hosts: ['reddit.com', 'v.redd.it'] },
];

const REJECTED_NON_VIDEO_MIMES = [
  'text/html',
  'application/xhtml+xml',
  'application/json',
  'text/plain',
  'application/xml',
  'text/xml',
  'text/javascript',
  'application/javascript',
  'image/',
];

const GENERIC_BINARY_MIMES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
]);

const ALLOWED_VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv']);

function hostMatchesDomain(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  const d = domain.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

export function detectUnsupportedPlatform(hostname: string): string | null {
  for (const rule of UNSUPPORTED_PLATFORM_RULES) {
    if (rule.hosts.some((d) => hostMatchesDomain(hostname, d))) {
      return rule.name;
    }
  }
  return null;
}

export function validateVideoImportUrl(rawInput: string): UrlValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a direct HTTP or HTTPS video file URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Invalid URL format. Enter a full https:// or http:// address pointing to a video file.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Protocol "${parsed.protocol}" is not permitted. Only HTTP and HTTPS video URLs are allowed.`,
    };
  }

  const platform = detectUnsupportedPlatform(parsed.hostname);
  if (platform) {
    return {
      valid: false,
      unsupportedPlatform: platform,
      error: `${platform} page links cannot be imported in browser-only mode. Download the video on your device and upload it directly using Local Video Upload.`,
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.href,
  };
}

export function extractFilenameFromHeadersAndUrl(
  contentDisposition: string | null,
  finalUrl: string,
  contentType: string | null
): string {
  if (contentDisposition) {
    const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
        if (decoded) return decoded;
      } catch {
        // ignore malformed encoding
      }
    }
    const basicMatch = /filename=["']?([^"';]+)["']?/i.exec(contentDisposition);
    if (basicMatch?.[1]?.trim()) {
      return basicMatch[1].trim();
    }
  }

  try {
    const u = new URL(finalUrl);
    const seg = u.pathname.split('/').filter(Boolean).pop();
    if (seg) {
      const decodedSeg = decodeURIComponent(seg);
      if (/\.[a-z0-9]{2,5}$/i.test(decodedSeg)) {
        return decodedSeg;
      }
    }
  } catch {
    // ignore
  }

  const mime = (contentType || '').split(';')[0].trim().toLowerCase();
  if (mime.includes('webm')) return `remote_video_${Date.now()}.webm`;
  if (mime.includes('quicktime')) return `remote_video_${Date.now()}.mov`;
  if (mime.includes('matroska')) return `remote_video_${Date.now()}.mkv`;
  return `remote_video_${Date.now()}.mp4`;
}

export function validateFetchedMediaHeaders(params: {
  finalUrl: string;
  status: number;
  ok: boolean;
  contentType: string | null;
  contentLength: number | null;
  maxSizeBytes: number;
  fileName: string;
}): { ok: boolean; error?: string; resolvedMime: string } {
  const { finalUrl, status, ok, contentType, contentLength, maxSizeBytes, fileName } = params;

  if (!ok) {
    if (status === 401 || status === 403) {
      return {
        ok: false,
        resolvedMime: '',
        error: `The remote server denied access (HTTP ${status}). Download the video and upload it locally.`,
      };
    }
    if (status === 404) {
      return {
        ok: false,
        resolvedMime: '',
        error: 'Video file was not found at this URL (HTTP 404). Check the link and try again.',
      };
    }
    return {
      ok: false,
      resolvedMime: '',
      error: `Remote server returned HTTP ${status}.`,
    };
  }

  let finalParsed: URL;
  try {
    finalParsed = new URL(finalUrl);
  } catch {
    return {
      ok: false,
      resolvedMime: '',
      error: 'Final redirect target returned an invalid URL.',
    };
  }

  if (finalParsed.protocol !== 'http:' && finalParsed.protocol !== 'https:') {
    return {
      ok: false,
      resolvedMime: '',
      error: `Redirect to non-HTTP protocol (${finalParsed.protocol}) was blocked for safety.`,
    };
  }

  const redirectedPlatform = detectUnsupportedPlatform(finalParsed.hostname);
  if (redirectedPlatform) {
    return {
      ok: false,
      resolvedMime: '',
      error: `URL redirected to ${redirectedPlatform}, which cannot be imported in browser-only mode. Download the video and upload it locally.`,
    };
  }

  if (contentLength !== null && Number.isFinite(contentLength) && contentLength > maxSizeBytes) {
    const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
    return {
      ok: false,
      resolvedMime: '',
      error: `Remote video (${Math.round(contentLength / (1024 * 1024))} MB) exceeds your configured ${maxMb} MB limit.`,
    };
  }

  const cleanMime = (contentType || '').split(';')[0].trim().toLowerCase();
  if (REJECTED_NON_VIDEO_MIMES.some((prefix) => cleanMime.startsWith(prefix))) {
    return {
      ok: false,
      resolvedMime: cleanMime,
      error: `URL returned "${cleanMime}" instead of a video stream. Paste a direct MP4, WebM, or MOV file URL.`,
    };
  }

  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  let resolvedMime = cleanMime;
  if (GENERIC_BINARY_MIMES.has(cleanMime)) {
    if (ext === 'webm') resolvedMime = 'video/webm';
    else if (ext === 'mov') resolvedMime = 'video/quicktime';
    else if (ext === 'mkv') resolvedMime = 'video/x-matroska';
    else resolvedMime = 'video/mp4';
  } else if (!cleanMime.startsWith('video/') && !ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      resolvedMime: cleanMime,
      error: `Unsupported Content-Type "${cleanMime}". Provide a direct MP4, WebM, or MOV video file.`,
    };
  }

  return { ok: true, resolvedMime };
}

export interface UrlImportProgress {
  receivedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  storageMode: 'opfs' | 'memory';
  statusText: string;
}

export interface UrlImportResult {
  file: File;
  metadata: VideoMetadata;
  objectUrl: string;
  storageMode: 'opfs' | 'memory';
}

export async function importVideoFromUrl(params: {
  url: string;
  maxSizeMb: number;
  signal?: AbortSignal;
  onProgress?: (progress: UrlImportProgress) => void;
}): Promise<UrlImportResult> {
  const { url, maxSizeMb, signal, onProgress } = params;

  const check = validateVideoImportUrl(url);
  if (!check.valid || !check.normalizedUrl) {
    throw new Error(check.error || 'Invalid video URL.');
  }

  const maxSizeBytes = Math.min(4096, Math.max(50, maxSizeMb)) * 1024 * 1024;
  onProgress?.({
    receivedBytes: 0,
    totalBytes: null,
    percent: null,
    storageMode: 'memory',
    statusText: 'Connecting to remote video host…',
  });

  let response: Response;
  try {
    response = await fetch(check.normalizedUrl, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Browser blocks cross-origin responses lacking CORS headers with TypeError
    throw new Error(CORS_BLOCKED_MESSAGE);
  }

  const finalUrl = response.url || check.normalizedUrl;
  const contentType = response.headers.get('content-type');
  const contentDisposition = response.headers.get('content-disposition');
  const rawLength = response.headers.get('content-length');
  const totalBytes = rawLength ? Number(rawLength) : null;
  const validTotalBytes = totalBytes && Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : null;

  const fileName = extractFilenameFromHeadersAndUrl(contentDisposition, finalUrl, contentType);
  const headerValidation = validateFetchedMediaHeaders({
    finalUrl,
    status: response.status,
    ok: response.ok,
    contentType,
    contentLength: validTotalBytes,
    maxSizeBytes,
    fileName,
  });

  if (!headerValidation.ok) {
    throw new Error(headerValidation.error || 'Remote video validation failed.');
  }

  const opfsKey = `${generateId('url')}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const opfsSession = await createOpfsWriteSession(opfsKey);
  const storageMode: 'opfs' | 'memory' = opfsSession ? 'opfs' : 'memory';
  const memoryChunks: Uint8Array[] = [];
  let receivedBytes = 0;

  try {
    if (response.body) {
      const reader = response.body.getReader();
      while (true) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw new DOMException('URL import cancelled', 'AbortError');
        }

        let readResult: ReadableStreamReadResult<Uint8Array>;
        try {
          readResult = await reader.read();
        } catch (streamErr) {
          if (streamErr instanceof DOMException && streamErr.name === 'AbortError') {
            throw streamErr;
          }
          throw new Error('Network connection was interrupted while downloading the video.');
        }

        const { done, value } = readResult;
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        receivedBytes += value.byteLength;
        if (receivedBytes > maxSizeBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(
            `Download aborted: video exceeded your configured ${maxSizeMb} MB import limit.`
          );
        }

        if (opfsSession) {
          await opfsSession.writeChunk(value);
        } else {
          memoryChunks.push(value);
        }

        const pct = validTotalBytes
          ? Math.min(99, Math.round((receivedBytes / validTotalBytes) * 100))
          : null;
        onProgress?.({
          receivedBytes,
          totalBytes: validTotalBytes,
          percent: pct,
          storageMode,
          statusText:
            storageMode === 'opfs'
              ? 'Streaming directly to browser OPFS storage…'
              : 'Downloading video locally…',
        });
      }
    } else {
      const buf = new Uint8Array(await response.arrayBuffer());
      receivedBytes = buf.byteLength;
      if (receivedBytes > maxSizeBytes) {
        throw new Error(`Video exceeds your configured ${maxSizeMb} MB import limit.`);
      }
      if (opfsSession) {
        await opfsSession.writeChunk(buf);
      } else {
        memoryChunks.push(buf);
      }
    }

    if (receivedBytes === 0) {
      throw new Error('Remote URL returned an empty (0-byte) response.');
    }

    const file = opfsSession
      ? await opfsSession.finalize(headerValidation.resolvedMime, fileName)
      : new File(
          memoryChunks.map((c) => new Uint8Array(c)),
          fileName,
          { type: headerValidation.resolvedMime }
        );

    // Clear chunk references promptly
    memoryChunks.length = 0;

    onProgress?.({
      receivedBytes,
      totalBytes: validTotalBytes,
      percent: 100,
      storageMode,
      statusText: 'Verifying browser video readability…',
    });

    const { metadata, objectUrl } = await probeVideoMetadata(file, fileName, 'url', {
      sourceUrl: finalUrl,
      opfsFileName: opfsSession ? opfsSession.fileName : undefined,
    });

    if (metadata.duration <= 0 || metadata.width <= 0 || metadata.height <= 0) {
      URL.revokeObjectURL(objectUrl);
      throw new Error('Downloaded file did not contain a readable video stream.');
    }

    return { file, metadata, objectUrl, storageMode };
  } catch (err) {
    if (opfsSession) {
      await opfsSession.abort();
      await deleteOpfsFile(opfsSession.fileName);
    }
    throw err;
  }
}
