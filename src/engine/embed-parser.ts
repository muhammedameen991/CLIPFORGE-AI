export type EmbedProviderId = 'youtube' | 'vimeo' | 'dailymotion' | 'loom';

export interface ParsedEmbedSource {
  valid: boolean;
  provider?: EmbedProviderId;
  providerLabel?: string;
  videoId?: string;
  canonicalUrl?: string;
  embedUrl?: string;
  initialStartSec?: number;
  supportsApiControls?: boolean;
  unsupportedPlatform?: string;
  isDirectVideoHint?: boolean;
  error?: string;
}

const UNSUPPORTED_EMBED_HOSTS: Array<{ name: string; hosts: string[]; reason: string }> = [
  {
    name: 'Instagram',
    hosts: ['instagram.com', 'instagr.am'],
    reason: 'Instagram does not provide a controllable public player API or permit third-party interactive embedding.',
  },
  {
    name: 'TikTok',
    hosts: ['tiktok.com'],
    reason: 'TikTok pages cannot be controlled via a playback API inside browser-only editors.',
  },
  {
    name: 'Facebook',
    hosts: ['facebook.com', 'fb.watch', 'fb.com'],
    reason: 'Facebook video links require login/platform scripts and do not expose playback timeline controls.',
  },
  {
    name: 'X (Twitter)',
    hosts: ['twitter.com', 'x.com', 't.co'],
    reason: 'X posts do not provide a direct embeddable video player API.',
  },
  {
    name: 'Twitch',
    hosts: ['twitch.tv'],
    reason: 'Twitch embeds enforce strict parent-domain allowlists that are incompatible with dynamic browser previews.',
  },
  {
    name: 'Reddit',
    hosts: ['reddit.com', 'v.redd.it'],
    reason: 'Reddit links do not provide a standard controllable embed video player.',
  },
  {
    name: 'DRM Streaming Platform',
    hosts: ['netflix.com', 'disneyplus.com', 'hulu.com', 'primevideo.com', 'max.com', 'tv.apple.com', 'spotify.com'],
    reason: 'DRM-protected streaming services block embedding and cannot be captured in browser mode.',
  },
];

function hostMatches(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  const d = domain.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

export function parseYouTubeTimeParam(raw: string | null): number {
  if (!raw) return 0;
  const clean = raw.trim().toLowerCase();
  if (/^\d+$/.test(clean)) return Number(clean);
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(clean);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const total = h * 3600 + m * 60 + s;
  return Number.isFinite(total) && total >= 0 ? total : 0;
}

export function parseEmbedSourceUrl(rawInput: string): ParsedEmbedSource {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Enter a supported video embed or watch link (e.g. YouTube or Vimeo).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Invalid URL format. Enter a full https:// link to a supported video.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Protocol "${parsed.protocol}" is not permitted. Only HTTP and HTTPS links are supported.`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const pathParts = parsed.pathname.split('/').filter(Boolean);

  // Direct media files belong in Direct Video URL tab
  if (/\.(mp4|webm|mov|m4v|mkv)$/i.test(parsed.pathname)) {
    return {
      valid: false,
      isDirectVideoHint: true,
      error: 'This looks like a direct video file URL rather than an embed link. Use the Direct Video URL tab to fetch it directly.',
    };
  }

  // 1. YouTube
  if (
    hostMatches(host, 'youtube.com') ||
    hostMatches(host, 'youtu.be') ||
    hostMatches(host, 'youtube-nocookie.com')
  ) {
    let videoId: string | null = null;
    if (hostMatches(host, 'youtu.be')) {
      videoId = pathParts[0] || null;
    } else if (parsed.searchParams.has('v')) {
      videoId = parsed.searchParams.get('v');
    } else if (
      pathParts.length >= 2 &&
      ['embed', 'shorts', 'live', 'v'].includes(pathParts[0])
    ) {
      videoId = pathParts[1];
    }

    if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      return {
        valid: false,
        error: 'Could not find a valid 11-character YouTube video ID in this URL.',
      };
    }

    const startParam = parsed.searchParams.get('t') || parsed.searchParams.get('start');
    const initialStartSec = parseYouTubeTimeParam(startParam);

    return {
      valid: true,
      provider: 'youtube',
      providerLabel: 'YouTube (Official IFrame API)',
      videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube.com/embed/${videoId}?enablejsapi=1&rel=0&playsinline=1`,
      initialStartSec,
      supportsApiControls: true,
    };
  }

  // 2. Vimeo
  if (hostMatches(host, 'vimeo.com') || hostMatches(host, 'player.vimeo.com')) {
    let videoId: string | null = null;
    for (let i = pathParts.length - 1; i >= 0; i--) {
      if (/^\d{5,15}$/.test(pathParts[i])) {
        videoId = pathParts[i];
        break;
      }
    }

    if (!videoId) {
      return {
        valid: false,
        error: 'Could not extract a numeric Vimeo video ID from this URL.',
      };
    }

    return {
      valid: true,
      provider: 'vimeo',
      providerLabel: 'Vimeo Player',
      videoId,
      canonicalUrl: `https://vimeo.com/${videoId}`,
      embedUrl: `https://player.vimeo.com/video/${videoId}?api=1`,
      initialStartSec: 0,
      supportsApiControls: true,
    };
  }

  // 3. Dailymotion
  if (hostMatches(host, 'dailymotion.com') || hostMatches(host, 'dai.ly')) {
    let videoId: string | null = null;
    if (hostMatches(host, 'dai.ly')) {
      videoId = pathParts[0] || null;
    } else if (pathParts[0] === 'video' && pathParts[1]) {
      videoId = pathParts[1].split('_')[0];
    } else if (pathParts[0] === 'embed' && pathParts[1] === 'video' && pathParts[2]) {
      videoId = pathParts[2];
    }

    if (!videoId || !/^[A-Za-z0-9]+$/.test(videoId)) {
      return {
        valid: false,
        error: 'Could not extract a valid Dailymotion video ID from this URL.',
      };
    }

    return {
      valid: true,
      provider: 'dailymotion',
      providerLabel: 'Dailymotion Embed',
      videoId,
      canonicalUrl: `https://www.dailymotion.com/video/${videoId}`,
      embedUrl: `https://www.dailymotion.com/embed/video/${videoId}`,
      initialStartSec: 0,
      supportsApiControls: false,
    };
  }

  // 4. Loom
  if (hostMatches(host, 'loom.com')) {
    const mode = pathParts[0];
    const videoId = pathParts[1];
    if ((mode === 'share' || mode === 'embed') && videoId && /^[A-Za-z0-9]{16,40}$/.test(videoId)) {
      return {
        valid: true,
        provider: 'loom',
        providerLabel: 'Loom Embed',
        videoId,
        canonicalUrl: `https://www.loom.com/share/${videoId}`,
        embedUrl: `https://www.loom.com/embed/${videoId}`,
        initialStartSec: 0,
        supportsApiControls: false,
      };
    }
    return {
      valid: false,
      error: 'Enter a valid Loom share or embed link (https://www.loom.com/share/...).',
    };
  }

  // 5. Explicitly unsupported / restricted sites
  for (const rule of UNSUPPORTED_EMBED_HOSTS) {
    if (rule.hosts.some((d) => hostMatches(host, d))) {
      return {
        valid: false,
        unsupportedPlatform: rule.name,
        error: `${rule.name}: ${rule.reason} Use Local Video Upload if you have permission and the source file.`,
      };
    }
  }

  return {
    valid: false,
    unsupportedPlatform: parsed.hostname,
    error: `Unrecognized embed host "${parsed.hostname}". Supported embed providers: YouTube, Vimeo, Dailymotion, and Loom. For direct MP4/WebM links, switch to Direct Video URL.`,
  };
}

export function mapYouTubeErrorCode(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID or embed parameters.';
    case 5:
      return 'The YouTube HTML5 player encountered a playback error in this browser.';
    case 100:
      return 'This YouTube video was not found, has been removed, or is set to private.';
    case 101:
    case 150:
      return 'Embedding has been disabled for this video by the uploader or rights holder. It cannot be loaded inside external players.';
    default:
      return `YouTube player reported an embed error (code ${code}).`;
  }
}

export function parseTimestampInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  const parts = trimmed.split(':').map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (parts.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

export interface ClipRangeValidation {
  valid: boolean;
  duration: number;
  error?: string;
}

export function validateClipSelectionRange(
  startSec: number,
  endSec: number,
  totalDurationSec: number | null
): ClipRangeValidation {
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) {
    return { valid: false, duration: 0, error: 'Start and end timestamps must be valid numbers.' };
  }
  if (startSec < 0) {
    return { valid: false, duration: 0, error: 'Start time cannot be negative.' };
  }
  if (endSec <= startSec) {
    return { valid: false, duration: 0, error: 'End time must be greater than start time.' };
  }
  const duration = endSec - startSec;
  if (duration < 1) {
    return { valid: false, duration, error: 'Selected segment must be at least 1 second long.' };
  }
  if (totalDurationSec !== null && totalDurationSec > 0 && endSec > totalDurationSec + 0.05) {
    return {
      valid: false,
      duration,
      error: `End time exceeds total video duration (${Math.floor(totalDurationSec)}s).`,
    };
  }
  return { valid: true, duration };
}
