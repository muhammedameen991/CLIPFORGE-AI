import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Film, Loader2 } from 'lucide-react';
import { mapYouTubeErrorCode, type ParsedEmbedSource } from '../engine/embed-parser';

export interface EmbedPlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  reviewSegment: (startSec: number, endSec: number) => void;
}

export interface EmbedVideoInfo {
  title: string;
  author: string;
  duration: number | null;
}

interface EmbedPlayerFrameProps {
  source: ParsedEmbedSource;
  onPlaybackStateChange?: (state: {
    ready: boolean;
    playing: boolean;
    currentTime: number;
    duration: number | null;
    info: EmbedVideoInfo | null;
  }) => void;
  onEmbedError?: (message: string) => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { title?: string; author?: string; video_id?: string };
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<NonNullable<Window['YT']>> | null = null;

function loadYouTubeIframeApi(): Promise<NonNullable<Window['YT']>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment.'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      ytApiPromise = null;
      reject(
        new Error(
          'Timed out loading the official YouTube IFrame Player API. Check network connectivity or browser tracker blockers.'
        )
      );
    }, 12000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevCallback) prevCallback();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API loaded without YT.Player.'));
      }
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        ytApiPromise = null;
        reject(
          new Error(
            'Could not load the official YouTube IFrame Player API script. Ensure youtube.com is reachable.'
          )
        );
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export const EmbedPlayerFrame = forwardRef<EmbedPlayerHandle, EmbedPlayerFrameProps>(
  function EmbedPlayerFrame({ source, onPlaybackStateChange, onEmbedError }, ref) {
    const ytHostRef = useRef<HTMLDivElement | null>(null);
    const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
    const vimeoIframeRef = useRef<HTMLIFrameElement | null>(null);

    const [loadingPlayer, setLoadingPlayer] = useState(true);
    const [playerError, setPlayerError] = useState<string | null>(null);
    const [videoInfo, setVideoInfo] = useState<EmbedVideoInfo | null>(null);

    const reviewEndRef = useRef<number | null>(null);
    const currentTimeRef = useRef(0);
    const durationRef = useRef<number | null>(null);
    const playingRef = useRef(false);
    const readyRef = useRef(false);
    const infoRef = useRef<EmbedVideoInfo | null>(null);

    const stateCbRef = useRef(onPlaybackStateChange);
    stateCbRef.current = onPlaybackStateChange;
    const errCbRef = useRef(onEmbedError);
    errCbRef.current = onEmbedError;

    const emitState = () => {
      stateCbRef.current?.({
        ready: readyRef.current,
        playing: playingRef.current,
        currentTime: currentTimeRef.current,
        duration: durationRef.current,
        info: infoRef.current,
      });
    };

    useImperativeHandle(ref, () => ({
      play: () => {
        reviewEndRef.current = null;
        if (source.provider === 'youtube' && ytPlayerRef.current) {
          ytPlayerRef.current.playVideo();
        } else if (source.provider === 'vimeo' && vimeoIframeRef.current?.contentWindow) {
          vimeoIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ method: 'play' }),
            'https://player.vimeo.com'
          );
        }
      },
      pause: () => {
        reviewEndRef.current = null;
        if (source.provider === 'youtube' && ytPlayerRef.current) {
          ytPlayerRef.current.pauseVideo();
        } else if (source.provider === 'vimeo' && vimeoIframeRef.current?.contentWindow) {
          vimeoIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ method: 'pause' }),
            'https://player.vimeo.com'
          );
        }
      },
      seekTo: (seconds: number) => {
        const clamped = Math.max(0, seconds);
        currentTimeRef.current = clamped;
        if (source.provider === 'youtube' && ytPlayerRef.current) {
          ytPlayerRef.current.seekTo(clamped, true);
        } else if (source.provider === 'vimeo' && vimeoIframeRef.current?.contentWindow) {
          vimeoIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ method: 'seekTo', value: clamped }),
            'https://player.vimeo.com'
          );
        }
        emitState();
      },
      reviewSegment: (startSec: number, endSec: number) => {
        reviewEndRef.current = endSec;
        currentTimeRef.current = startSec;
        if (source.provider === 'youtube' && ytPlayerRef.current) {
          ytPlayerRef.current.seekTo(startSec, true);
          ytPlayerRef.current.playVideo();
        } else if (source.provider === 'vimeo' && vimeoIframeRef.current?.contentWindow) {
          vimeoIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ method: 'seekTo', value: startSec }),
            'https://player.vimeo.com'
          );
          vimeoIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ method: 'play' }),
            'https://player.vimeo.com'
          );
        }
        emitState();
      },
    }));

    // YouTube IFrame Player API lifecycle
    useEffect(() => {
      if (!source.valid || source.provider !== 'youtube' || !source.videoId) return;

      let cancelled = false;
      let pollId: number | null = null;

      setLoadingPlayer(true);
      setPlayerError(null);
      setVideoInfo(null);
      readyRef.current = false;
      playingRef.current = false;
      currentTimeRef.current = source.initialStartSec || 0;
      durationRef.current = null;
      infoRef.current = null;
      reviewEndRef.current = null;

      loadYouTubeIframeApi()
        .then((YT) => {
          if (cancelled || !ytHostRef.current) return;

          ytHostRef.current.innerHTML = '';
          const mountNode = document.createElement('div');
          mountNode.className = 'w-full h-full';
          ytHostRef.current.appendChild(mountNode);

          const player = new YT.Player(mountNode, {
            videoId: source.videoId!,
            playerVars: {
              enablejsapi: 1,
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              start: Math.floor(source.initialStartSec || 0),
              origin: window.location.origin,
            },
            events: {
              onReady: (e) => {
                if (cancelled) return;
                setLoadingPlayer(false);
                readyRef.current = true;
                const dur = e.target.getDuration?.() || 0;
                durationRef.current = dur > 0 ? dur : null;
                const data = e.target.getVideoData?.();
                const nextInfo: EmbedVideoInfo = {
                  title: data?.title?.trim() || `YouTube Video (${source.videoId})`,
                  author: data?.author?.trim() || 'YouTube Creator',
                  duration: durationRef.current,
                };
                infoRef.current = nextInfo;
                setVideoInfo(nextInfo);
                emitState();
              },
              onStateChange: (e) => {
                if (cancelled) return;
                const playingState = YT.PlayerState?.PLAYING ?? 1;
                playingRef.current = e.data === playingState;
                const dur = e.target.getDuration?.() || 0;
                if (dur > 0) durationRef.current = dur;
                const data = e.target.getVideoData?.();
                if (data?.title) {
                  const nextInfo: EmbedVideoInfo = {
                    title: data.title,
                    author: data.author || infoRef.current?.author || 'YouTube Creator',
                    duration: durationRef.current,
                  };
                  infoRef.current = nextInfo;
                  setVideoInfo(nextInfo);
                }
                emitState();
              },
              onError: (e) => {
                if (cancelled) return;
                setLoadingPlayer(false);
                readyRef.current = false;
                playingRef.current = false;
                const msg = mapYouTubeErrorCode(e.data);
                setPlayerError(msg);
                errCbRef.current?.(msg);
                emitState();
              },
            },
          });

          ytPlayerRef.current = player;

          pollId = window.setInterval(() => {
            if (cancelled || !ytPlayerRef.current || !readyRef.current) return;
            try {
              const t = ytPlayerRef.current.getCurrentTime?.();
              if (typeof t === 'number' && Number.isFinite(t)) {
                currentTimeRef.current = t;
                if (reviewEndRef.current !== null && playingRef.current && t >= reviewEndRef.current) {
                  reviewEndRef.current = null;
                  ytPlayerRef.current.pauseVideo();
                  playingRef.current = false;
                }
                emitState();
              }
            } catch {
              // ignore transient YT polling errors during teardown
            }
          }, 250);
        })
        .catch((err) => {
          if (cancelled) return;
          setLoadingPlayer(false);
          const msg = err instanceof Error ? err.message : 'Unable to load YouTube Player API.';
          setPlayerError(msg);
          errCbRef.current?.(msg);
        });

      return () => {
        cancelled = true;
        if (pollId !== null) window.clearInterval(pollId);
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {
            // ignore
          }
          ytPlayerRef.current = null;
        }
      };
    }, [source.valid, source.provider, source.videoId, source.initialStartSec]);

    // Vimeo postMessage listener
    useEffect(() => {
      if (!source.valid || source.provider !== 'vimeo' || !source.videoId) return;

      setLoadingPlayer(true);
      setPlayerError(null);
      readyRef.current = false;
      playingRef.current = false;
      currentTimeRef.current = 0;
      durationRef.current = null;
      const baseInfo: EmbedVideoInfo = {
        title: `Vimeo Video #${source.videoId}`,
        author: 'Vimeo Player',
        duration: null,
      };
      infoRef.current = baseInfo;
      setVideoInfo(baseInfo);

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== 'https://player.vimeo.com') return;
        let payload: { event?: string; method?: string; value?: number; data?: { seconds?: number; duration?: number; message?: string } };
        try {
          payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        } catch {
          return;
        }
        if (!payload) return;

        if (payload.event === 'ready') {
          setLoadingPlayer(false);
          readyRef.current = true;
          const win = vimeoIframeRef.current?.contentWindow;
          if (win) {
            win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'timeupdate' }), 'https://player.vimeo.com');
            win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'play' }), 'https://player.vimeo.com');
            win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'pause' }), 'https://player.vimeo.com');
            win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'error' }), 'https://player.vimeo.com');
            win.postMessage(JSON.stringify({ method: 'getDuration' }), 'https://player.vimeo.com');
          }
          emitState();
        } else if (payload.method === 'getDuration' && typeof payload.value === 'number') {
          durationRef.current = payload.value;
          infoRef.current = { ...baseInfo, duration: payload.value };
          setVideoInfo(infoRef.current);
          emitState();
        } else if (payload.event === 'timeupdate' && typeof payload.data?.seconds === 'number') {
          currentTimeRef.current = payload.data.seconds;
          if (typeof payload.data.duration === 'number' && payload.data.duration > 0) {
            durationRef.current = payload.data.duration;
          }
          if (
            reviewEndRef.current !== null &&
            playingRef.current &&
            payload.data.seconds >= reviewEndRef.current
          ) {
            reviewEndRef.current = null;
            vimeoIframeRef.current?.contentWindow?.postMessage(
              JSON.stringify({ method: 'pause' }),
              'https://player.vimeo.com'
            );
            playingRef.current = false;
          }
          emitState();
        } else if (payload.event === 'play') {
          playingRef.current = true;
          emitState();
        } else if (payload.event === 'pause') {
          playingRef.current = false;
          emitState();
        } else if (payload.event === 'error') {
          const msg = payload.data?.message || 'Vimeo player could not load or embed this video.';
          setPlayerError(msg);
          errCbRef.current?.(msg);
        }
      };

      window.addEventListener('message', onMessage);
      return () => window.removeEventListener('message', onMessage);
    }, [source.valid, source.provider, source.videoId]);

    // Standard iframe providers (Dailymotion / Loom)
    useEffect(() => {
      if (!source.valid || source.provider === 'youtube' || source.provider === 'vimeo') return;
      setLoadingPlayer(false);
      setPlayerError(null);
      readyRef.current = true;
      playingRef.current = false;
      currentTimeRef.current = 0;
      durationRef.current = null;
      const info: EmbedVideoInfo = {
        title: `${source.providerLabel || 'Embedded Video'} (${source.videoId})`,
        author: source.providerLabel || 'Embed Provider',
        duration: null,
      };
      infoRef.current = info;
      setVideoInfo(info);
      emitState();
    }, [source.valid, source.provider, source.providerLabel, source.videoId]);

    if (!source.valid || !source.embedUrl) return null;

    return (
      <div className="cf-surface rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-black/10 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Film className="w-4 h-4 text-[#7965FF] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {videoInfo?.title || `${source.providerLabel || 'Embed Player'}`}
              </p>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] truncate">
                {source.providerLabel}
                {videoInfo?.author ? ` · ${videoInfo.author}` : ''}
              </p>
            </div>
          </div>

          {source.canonicalUrl && (
            <a
              href={source.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7965FF] hover:underline shrink-0"
            >
              <span>Open Source Link</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>

        <div className="aspect-video bg-[#090B10] relative flex items-center justify-center">
          {source.provider === 'youtube' && (
            <div ref={ytHostRef} className="w-full h-full" />
          )}

          {source.provider === 'vimeo' && (
            <iframe
              ref={vimeoIframeRef}
              src={source.embedUrl}
              title="Vimeo Embedded Video"
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0"
              onLoad={() => setLoadingPlayer(false)}
            />
          )}

          {source.provider !== 'youtube' && source.provider !== 'vimeo' && (
            <iframe
              src={source.embedUrl}
              title={source.providerLabel || 'Embedded Video'}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0"
            />
          )}

          {loadingPlayer && !playerError && (
            <div className="absolute inset-0 bg-[#090B10]/85 flex flex-col items-center justify-center gap-2 text-xs text-[#929BAD] pointer-events-none">
              <Loader2 className="w-6 h-6 animate-spin text-[#7965FF]" aria-hidden="true" />
              <span>Initializing official embed player…</span>
            </div>
          )}

          {playerError && (
            <div className="absolute inset-0 bg-[#090B10]/95 p-6 flex flex-col items-center justify-center text-center gap-3">
              <AlertTriangle className="w-8 h-8 text-rose-400" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="font-display font-semibold text-sm text-rose-200">
                  Embedded Playback Unavailable
                </p>
                <p className="text-xs text-rose-300/90 leading-relaxed">{playerError}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);
