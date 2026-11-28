import type {
  SubtitleStyle,
  SubtitleTemplateId,
  TranscriptCue,
  TranscriptWord,
} from '../types';
import { clamp } from '../utils/format';

export interface SubtitleTemplatePreset {
  id: SubtitleTemplateId;
  name: string;
  description: string;
  style: SubtitleStyle;
}

export const SUBTITLE_TEMPLATES: SubtitleTemplatePreset[] = [
  {
    id: 'classic-white',
    name: 'Classic White',
    description: 'Clean white typography with crisp dark outline for universal readability.',
    style: {
      templateId: 'classic-white',
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '700',
      fontSize: 54,
      textColor: '#FFFFFF',
      highlightColor: '#24D6A5',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      outlineColor: '#090B10',
      outlineWidth: 6,
      shadowBlur: 10,
      positionY: 0.78,
      maxCharsPerLine: 26,
      wordHighlight: false,
      uppercase: false,
    },
  },
  {
    id: 'bold-yellow',
    name: 'Bold Yellow',
    description: 'High-contrast yellow captions built for fast-paced vertical storytelling.',
    style: {
      templateId: 'bold-yellow',
      fontFamily: 'Manrope',
      fontWeight: '800',
      fontSize: 58,
      textColor: '#FFE14D',
      highlightColor: '#FFFFFF',
      backgroundColor: '#090B10',
      backgroundOpacity: 0.35,
      outlineColor: '#000000',
      outlineWidth: 7,
      shadowBlur: 12,
      positionY: 0.76,
      maxCharsPerLine: 22,
      wordHighlight: false,
      uppercase: true,
    },
  },
  {
    id: 'modern-minimal',
    name: 'Modern Minimal',
    description: 'Subtle translucent dark backdrop with balanced sans-serif letterforms.',
    style: {
      templateId: 'modern-minimal',
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '600',
      fontSize: 48,
      textColor: '#F5F7FF',
      highlightColor: '#7965FF',
      backgroundColor: '#090B10',
      backgroundOpacity: 0.68,
      outlineColor: '#090B10',
      outlineWidth: 0,
      shadowBlur: 4,
      positionY: 0.8,
      maxCharsPerLine: 30,
      wordHighlight: false,
      uppercase: false,
    },
  },
  {
    id: 'karaoke-highlight',
    name: 'Karaoke Highlight',
    description: 'Active word emphasis synced to spoken word timestamps.',
    style: {
      templateId: 'karaoke-highlight',
      fontFamily: 'Manrope',
      fontWeight: '800',
      fontSize: 58,
      textColor: '#F5F7FF',
      highlightColor: '#24D6A5',
      backgroundColor: '#10141D',
      backgroundOpacity: 0.72,
      outlineColor: '#090B10',
      outlineWidth: 5,
      shadowBlur: 8,
      positionY: 0.75,
      maxCharsPerLine: 22,
      wordHighlight: true,
      uppercase: false,
    },
  },
  {
    id: 'gaming-captions',
    name: 'Gaming Captions',
    description: 'Punchy uppercase captions with high-visibility violet highlight.',
    style: {
      templateId: 'gaming-captions',
      fontFamily: 'Manrope',
      fontWeight: '800',
      fontSize: 60,
      textColor: '#FFFFFF',
      highlightColor: '#7965FF',
      backgroundColor: '#090B10',
      backgroundOpacity: 0.45,
      outlineColor: '#000000',
      outlineWidth: 8,
      shadowBlur: 14,
      positionY: 0.72,
      maxCharsPerLine: 20,
      wordHighlight: true,
      uppercase: true,
    },
  },
  {
    id: 'podcast-captions',
    name: 'Podcast Captions',
    description: 'Warm, studio-grade two-line subtitles tuned for spoken interviews.',
    style: {
      templateId: 'podcast-captions',
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '700',
      fontSize: 52,
      textColor: '#F5F7FF',
      highlightColor: '#FBBF24',
      backgroundColor: '#151B27',
      backgroundOpacity: 0.82,
      outlineColor: '#090B10',
      outlineWidth: 2,
      shadowBlur: 6,
      positionY: 0.79,
      maxCharsPerLine: 28,
      wordHighlight: true,
      uppercase: false,
    },
  },
  {
    id: 'clean-documentary',
    name: 'Clean Documentary',
    description: 'Neutral lower-third editorial captions for explainers and tutorials.',
    style: {
      templateId: 'clean-documentary',
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '500',
      fontSize: 44,
      textColor: '#F5F7FF',
      highlightColor: '#FFFFFF',
      backgroundColor: '#090B10',
      backgroundOpacity: 0.75,
      outlineColor: '#090B10',
      outlineWidth: 0,
      shadowBlur: 2,
      positionY: 0.84,
      maxCharsPerLine: 34,
      wordHighlight: false,
      uppercase: false,
    },
  },
  {
    id: 'gradient-accent',
    name: 'Gradient Accent',
    description: 'Deep obsidian caption plate with accented active phrase emphasis.',
    style: {
      templateId: 'gradient-accent',
      fontFamily: 'Manrope',
      fontWeight: '700',
      fontSize: 54,
      textColor: '#F5F7FF',
      highlightColor: '#7965FF',
      backgroundColor: '#151B27',
      backgroundOpacity: 0.85,
      outlineColor: '#090B10',
      outlineWidth: 3,
      shadowBlur: 10,
      positionY: 0.77,
      maxCharsPerLine: 24,
      wordHighlight: true,
      uppercase: false,
    },
  },
];

export function getSubtitleTemplate(id: SubtitleTemplateId): SubtitleStyle {
  const found = SUBTITLE_TEMPLATES.find((t) => t.id === id);
  return { ...(found ? found.style : SUBTITLE_TEMPLATES[0].style) };
}

/**
 * Wraps caption text cleanly without splitting words, keeping lines <= maxCharsPerLine.
 */
export function wrapCaptionLines(text: string, maxCharsPerLine: number): string[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  const limit = Math.max(10, maxCharsPerLine);
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= limit) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Extracts and clamps transcript cues overlapping [clipStart, clipEnd].
 * Preserves original source timestamps inside cues unless offsetToZero is true.
 */
export function sliceCuesForClip(
  cues: TranscriptCue[],
  clipStart: number,
  clipEnd: number,
  offsetToZero = false
): TranscriptCue[] {
  const results: TranscriptCue[] = [];
  for (const cue of cues) {
    if (cue.end <= clipStart || cue.start >= clipEnd) continue;
    const clampedStart = Math.max(clipStart, cue.start);
    const clampedEnd = Math.min(clipEnd, cue.end);
    if (clampedEnd - clampedStart < 0.08) continue;

    const shift = offsetToZero ? -clipStart : 0;
    const words: TranscriptWord[] | undefined = cue.words
      ?.filter((w) => w.end > clipStart && w.start < clipEnd)
      .map((w) => ({
        text: w.text,
        start: Math.max(clipStart, w.start) + shift,
        end: Math.min(clipEnd, w.end) + shift,
      }));

    results.push({
      id: cue.id,
      start: clampedStart + shift,
      end: clampedEnd + shift,
      text: cue.text,
      words,
    });
  }
  return results;
}

function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(
    2,
    '0'
  )},${String(ms % 1000).padStart(3, '0')}`;
}

function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(',', '.');
}

export function cuesToSrt(cues: TranscriptCue[], maxCharsPerLine = 32): string {
  return cues
    .map((cue, idx) => {
      const lines = wrapCaptionLines(cue.text, maxCharsPerLine).join('\n');
      return `${idx + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${lines}`;
    })
    .join('\n\n')
    .concat(cues.length ? '\n' : '');
}

export function cuesToVtt(cues: TranscriptCue[], maxCharsPerLine = 32): string {
  const body = cues
    .map((cue) => {
      const lines = wrapCaptionLines(cue.text, maxCharsPerLine).join('\n');
      return `${formatVttTime(cue.start)} --> ${formatVttTime(cue.end)}\n${lines}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}${body ? '\n' : ''}`;
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${clamp(opacity, 0, 1)})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${clamp(opacity, 0, 1)})`;
  }
  return `rgba(9,11,16,${clamp(opacity, 0, 1)})`;
}

/**
 * Renders the active subtitle cue at `sourceTime` directly onto a Canvas 2D context,
 * keeping captions inside horizontal and vertical safe areas and matching live preview & burned export.
 */
export function renderSubtitleOverlay(
  ctx: CanvasRenderingContext2D,
  cues: TranscriptCue[],
  style: SubtitleStyle,
  sourceTime: number,
  frameWidth: number,
  frameHeight: number
): void {
  const activeCue = cues.find((c) => sourceTime >= c.start && sourceTime <= c.end);
  if (!activeCue || !activeCue.text.trim()) return;

  const scaleFactor = frameHeight / 1920;
  const fontSize = Math.max(16, Math.round(style.fontSize * Math.max(0.55, scaleFactor)));
  const lineHeight = Math.round(fontSize * 1.28);
  const safeSidePadding = Math.round(frameWidth * 0.08);
  const maxTextWidth = frameWidth - safeSidePadding * 2;

  ctx.save();
  ctx.font = `${style.fontWeight} ${fontSize}px "${style.fontFamily}", "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const displayText = style.uppercase ? activeCue.text.toUpperCase() : activeCue.text;

  // Build lines of word tokens so we can do word-level karaoke highlighting cleanly
  interface Token {
    text: string;
    active: boolean;
  }

  let linesTokens: Token[][] = [];
  if (style.wordHighlight && activeCue.words && activeCue.words.length > 0) {
    const wordTokens: Token[] = activeCue.words.map((w) => ({
      text: style.uppercase ? w.text.toUpperCase() : w.text,
      active: sourceTime >= w.start && sourceTime <= w.end,
    }));
    // Group word tokens by maxCharsPerLine and canvas width
    let currentLine: Token[] = [];
    let currentChars = 0;
    for (const tok of wordTokens) {
      const nextLen = currentChars === 0 ? tok.text.length : currentChars + 1 + tok.text.length;
      if (currentLine.length > 0 && nextLen > style.maxCharsPerLine) {
        linesTokens.push(currentLine);
        currentLine = [tok];
        currentChars = tok.text.length;
      } else {
        currentLine.push(tok);
        currentChars = nextLen;
      }
    }
    if (currentLine.length > 0) linesTokens.push(currentLine);
  } else {
    const wrapped = wrapCaptionLines(displayText, style.maxCharsPerLine);
    linesTokens = wrapped.map((line) => [{ text: line, active: false }]);
  }

  // Keep inside vertical safe area (12%..88%)
  const safeY = clamp(style.positionY, 0.14, 0.88) * frameHeight;
  const totalBlockHeight = linesTokens.length * lineHeight;
  const startY = safeY - totalBlockHeight / 2 + lineHeight / 2;

  // Measure widest line for backdrop plate
  let widestLine = 0;
  for (const line of linesTokens) {
    const lineStr = line.map((t) => t.text).join(' ');
    widestLine = Math.min(maxTextWidth, Math.max(widestLine, ctx.measureText(lineStr).width));
  }

  if (style.backgroundOpacity > 0.01) {
    const padX = Math.round(fontSize * 0.45);
    const padY = Math.round(fontSize * 0.28);
    const boxW = Math.min(frameWidth - safeSidePadding, widestLine + padX * 2);
    const boxH = totalBlockHeight + padY * 2;
    const boxX = (frameWidth - boxW) / 2;
    const boxY = safeY - boxH / 2;
    const radius = Math.round(fontSize * 0.25);

    ctx.fillStyle = hexToRgba(style.backgroundColor, style.backgroundOpacity);
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, radius);
    ctx.fill();

    if (style.templateId === 'gradient-accent') {
      ctx.strokeStyle = hexToRgba(style.highlightColor, 0.55);
      ctx.lineWidth = Math.max(1.5, Math.round(2 * scaleFactor));
      ctx.stroke();
    }
  }

  // Render each line
  linesTokens.forEach((tokens, lineIdx) => {
    const y = startY + lineIdx * lineHeight;
    const fullLine = tokens.map((t) => t.text).join(' ');

    if (tokens.length === 1 && !tokens[0].active) {
      if (style.shadowBlur > 0) {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = style.shadowBlur * Math.max(0.6, scaleFactor);
        ctx.shadowOffsetY = 2;
      }
      if (style.outlineWidth > 0) {
        ctx.strokeStyle = style.outlineColor;
        ctx.lineWidth = Math.max(2, style.outlineWidth * Math.max(0.6, scaleFactor));
        ctx.lineJoin = 'round';
        ctx.strokeText(fullLine, frameWidth / 2, y, maxTextWidth);
      }
      ctx.fillStyle = style.textColor;
      ctx.fillText(fullLine, frameWidth / 2, y, maxTextWidth);
      ctx.shadowBlur = 0;
      return;
    }

    // Word-by-word positioned rendering for karaoke highlight
    const spaceWidth = ctx.measureText(' ').width;
    const tokenWidths = tokens.map((t) => ctx.measureText(t.text).width);
    const totalLineWidth =
      tokenWidths.reduce((a, b) => a + b, 0) + spaceWidth * Math.max(0, tokens.length - 1);
    const compressRatio = totalLineWidth > maxTextWidth ? maxTextWidth / totalLineWidth : 1;
    let cursorX = frameWidth / 2 - (totalLineWidth * compressRatio) / 2;

    ctx.textAlign = 'left';
    tokens.forEach((tok, idx) => {
      const w = tokenWidths[idx] * compressRatio;
      if (tok.active && style.templateId === 'karaoke-highlight') {
        const pillPadX = Math.round(fontSize * 0.14);
        const pillPadY = Math.round(fontSize * 0.1);
        ctx.fillStyle = hexToRgba(style.highlightColor, 0.24);
        ctx.beginPath();
        ctx.roundRect(
          cursorX - pillPadX,
          y - fontSize / 2 - pillPadY,
          w + pillPadX * 2,
          fontSize + pillPadY * 2,
          6
        );
        ctx.fill();
      }

      if (style.shadowBlur > 0) {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = style.shadowBlur * Math.max(0.6, scaleFactor);
      }
      if (style.outlineWidth > 0) {
        ctx.strokeStyle = style.outlineColor;
        ctx.lineWidth = Math.max(2, style.outlineWidth * Math.max(0.6, scaleFactor));
        ctx.lineJoin = 'round';
        ctx.strokeText(tok.text, cursorX, y, w);
      }
      ctx.fillStyle = tok.active ? style.highlightColor : style.textColor;
      ctx.fillText(tok.text, cursorX, y, w);
      ctx.shadowBlur = 0;
      cursorX += w + spaceWidth * compressRatio;
    });
    ctx.textAlign = 'center';
  });

  ctx.restore();
}
