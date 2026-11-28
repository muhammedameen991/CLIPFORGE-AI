import { useEffect, useState } from 'react';
import { Play, Pause, Eye, Flag, AlertTriangle, Minus, Plus } from 'lucide-react';
import { formatTimecode } from '../utils/format';
import { parseTimestampInput, validateClipSelectionRange } from '../engine/embed-parser';

interface EmbedClipTimelineProps {
  supportsApiControls: boolean;
  playerReady: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number | null;
  startTime: number;
  endTime: number;
  onChangeStart: (sec: number) => void;
  onChangeEnd: (sec: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (sec: number) => void;
  onReviewSegment: () => void;
}

export function EmbedClipTimeline({
  supportsApiControls,
  playerReady,
  isPlaying,
  currentTime,
  duration,
  startTime,
  endTime,
  onChangeStart,
  onChangeEnd,
  onPlay,
  onPause,
  onSeek,
  onReviewSegment,
}: EmbedClipTimelineProps) {
  const [startDraft, setStartDraft] = useState(formatTimecode(startTime));
  const [endDraft, setEndDraft] = useState(formatTimecode(endTime));
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    setStartDraft(formatTimecode(startTime));
  }, [startTime]);

  useEffect(() => {
    setEndDraft(formatTimecode(endTime));
  }, [endTime]);

  const rangeCheck = validateClipSelectionRange(startTime, endTime, duration);
  const trackMax = duration && duration > 0 ? duration : Math.max(endTime + 15, 60);
  const startPct = Math.min(100, Math.max(0, (startTime / trackMax) * 100));
  const endPct = Math.min(100, Math.max(startPct, (endTime / trackMax) * 100));
  const playheadPct = Math.min(100, Math.max(0, (currentTime / trackMax) * 100));

  const commitStartText = () => {
    const parsed = parseTimestampInput(startDraft);
    if (parsed === null) {
      setInputError('Invalid start timestamp. Use MM:SS, HH:MM:SS, or seconds.');
      setStartDraft(formatTimecode(startTime));
      return;
    }
    const maxAllowed = duration && duration > 0 ? Math.max(0, duration - 1) : parsed;
    const nextStart = Math.min(parsed, maxAllowed);
    setInputError(null);
    onChangeStart(Number(nextStart.toFixed(1)));
  };

  const commitEndText = () => {
    const parsed = parseTimestampInput(endDraft);
    if (parsed === null) {
      setInputError('Invalid end timestamp. Use MM:SS, HH:MM:SS, or seconds.');
      setEndDraft(formatTimecode(endTime));
      return;
    }
    const clamped = duration && duration > 0 ? Math.min(parsed, duration) : parsed;
    setInputError(null);
    onChangeEnd(Number(clamped.toFixed(1)));
  };

  const stepStart = (delta: number) => {
    setInputError(null);
    const next = Math.max(0, startTime + delta);
    onChangeStart(Number(next.toFixed(1)));
  };

  const stepEnd = (delta: number) => {
    setInputError(null);
    const maxLimit = duration && duration > 0 ? duration : Infinity;
    const next = Math.min(maxLimit, Math.max(0, endTime + delta));
    onChangeEnd(Number(next.toFixed(1)));
  };

  return (
    <div className="cf-surface rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-base">Clip Selection Timeline</h3>
          <p className="text-xs text-[#525D73] dark:text-[#929BAD]">
            {supportsApiControls
              ? 'Scrub or use playback position to mark the exact segment you want to review and capture.'
              : 'This embed provider does not expose playback time over postMessage—set your Start and End timestamps manually.'}
          </p>
        </div>

        {/* Start / End / Duration readout */}
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums bg-black/5 dark:bg-[#090B10] px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/[0.08]">
          <span>
            Start: <strong className="text-[#111625] dark:text-[#F5F7FF]">{formatTimecode(startTime)}</strong>
          </span>
          <span>
            End: <strong className="text-[#111625] dark:text-[#F5F7FF]">{formatTimecode(endTime)}</strong>
          </span>
          <span>
            Duration:{' '}
            <strong className={rangeCheck.valid ? 'text-[#24D6A5]' : 'text-rose-400'}>
              {rangeCheck.valid ? formatTimecode(rangeCheck.duration) : 'Invalid'}
            </strong>
          </span>
        </div>
      </div>

      {/* Interactive Timeline Bar */}
      <div className="space-y-2">
        <div
          role="slider"
          aria-label="Timeline playhead position"
          aria-valuemin={0}
          aria-valuemax={Math.round(trackMax)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            if (!supportsApiControls || !playerReady) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            onSeek(Number((ratio * trackMax).toFixed(1)));
          }}
          className={`relative h-10 rounded-xl bg-black/10 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.08] overflow-hidden ${
            supportsApiControls && playerReady ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          {/* Selected Segment Window */}
          <div
            className="absolute top-0 bottom-0 bg-[#7965FF]/25 border-x-2 border-[#7965FF]"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0.8, endPct - startPct)}%`,
            }}
          />

          {/* Live Playhead */}
          {supportsApiControls && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#24D6A5] pointer-events-none"
              style={{ left: `${playheadPct}%` }}
            />
          )}

          <div className="relative z-10 h-full px-3 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#525D73] dark:text-[#929BAD] pointer-events-none">
            <span>00:00</span>
            {supportsApiControls && (
              <span className="text-[#24D6A5] font-semibold">
                Playhead: {formatTimecode(currentTime)}
              </span>
            )}
            <span>{duration && duration > 0 ? formatTimecode(duration) : 'Duration N/A'}</span>
          </div>
        </div>

        {/* Range Sliders when total duration is known */}
        {duration && duration > 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="space-y-1 text-xs text-[#525D73] dark:text-[#929BAD]">
              <span className="flex justify-between">
                <span>Start Slider</span>
                <span className="font-mono tabular-nums">{formatTimecode(startTime)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0, duration - 1)}
                step={0.5}
                value={Math.min(startTime, Math.max(0, duration - 1))}
                onChange={(e) => onChangeStart(Number(e.target.value))}
                className="w-full accent-[#7965FF]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#525D73] dark:text-[#929BAD]">
              <span className="flex justify-between">
                <span>End Slider</span>
                <span className="font-mono tabular-nums">{formatTimecode(endTime)}</span>
              </span>
              <input
                type="range"
                min={1}
                max={duration}
                step={0.5}
                value={Math.min(duration, Math.max(1, endTime))}
                onChange={(e) => onChangeEnd(Number(e.target.value))}
                className="w-full accent-[#24D6A5]"
              />
            </label>
          </div>
        )}
      </div>

      {/* Playback Controls & Set From Current */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {supportsApiControls && (
            <>
              <button
                type="button"
                disabled={!playerReady}
                onClick={isPlaying ? onPause : onPlay}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-40 transition-colors"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                disabled={!playerReady || !rangeCheck.valid}
                onClick={onReviewSegment}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#24D6A5]/15 text-[#24D6A5] border border-[#24D6A5]/30 hover:bg-[#24D6A5]/25 disabled:opacity-40 transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Review Segment</span>
              </button>

              <button
                type="button"
                disabled={!playerReady}
                onClick={() => {
                  setInputError(null);
                  onChangeStart(Number(currentTime.toFixed(1)));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] disabled:opacity-40 transition-colors"
              >
                <Flag className="w-3.5 h-3.5 text-[#7965FF]" />
                <span>Set Start ({formatTimecode(currentTime)})</span>
              </button>

              <button
                type="button"
                disabled={!playerReady}
                onClick={() => {
                  setInputError(null);
                  onChangeEnd(Number(currentTime.toFixed(1)));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] disabled:opacity-40 transition-colors"
              >
                <Flag className="w-3.5 h-3.5 text-[#24D6A5]" />
                <span>Set End ({formatTimecode(currentTime)})</span>
              </button>
            </>
          )}
        </div>

        {/* Manual Start & End Timestamp Editors */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <label htmlFor="embed-start-input" className="text-xs text-[#525D73] dark:text-[#929BAD] mr-1">
              Start
            </label>
            <button
              type="button"
              onClick={() => stepStart(-1)}
              aria-label="Decrease start time by 1 second"
              className="p-1.5 rounded-md bg-black/5 dark:bg-white/[0.06] hover:bg-white/10"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              id="embed-start-input"
              type="text"
              value={startDraft}
              onChange={(e) => setStartDraft(e.target.value)}
              onBlur={commitStartText}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitStartText();
                }
              }}
              className="w-20 px-2 py-1.5 rounded-lg text-xs font-mono tabular-nums text-center bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            />
            <button
              type="button"
              onClick={() => stepStart(1)}
              aria-label="Increase start time by 1 second"
              className="p-1.5 rounded-md bg-black/5 dark:bg-white/[0.06] hover:bg-white/10"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <label htmlFor="embed-end-input" className="text-xs text-[#525D73] dark:text-[#929BAD] mr-1">
              End
            </label>
            <button
              type="button"
              onClick={() => stepEnd(-1)}
              aria-label="Decrease end time by 1 second"
              className="p-1.5 rounded-md bg-black/5 dark:bg-white/[0.06] hover:bg-white/10"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              id="embed-end-input"
              type="text"
              value={endDraft}
              onChange={(e) => setEndDraft(e.target.value)}
              onBlur={commitEndText}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEndText();
                }
              }}
              className="w-20 px-2 py-1.5 rounded-lg text-xs font-mono tabular-nums text-center bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            />
            <button
              type="button"
              onClick={() => stepEnd(1)}
              aria-label="Increase end time by 1 second"
              className="p-1.5 rounded-md bg-black/5 dark:bg-white/[0.06] hover:bg-white/10"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {(inputError || !rangeCheck.valid) && (
        <div
          role="alert"
          className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>{inputError || rangeCheck.error}</span>
        </div>
      )}
    </div>
  );
}
