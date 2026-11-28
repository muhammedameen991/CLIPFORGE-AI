import type {
  AnalysisConfig,
  ClipCandidateMeta,
  CropKeyframe,
  TranscriptCue,
} from '../types';
import { clamp } from '../utils/format';

export interface AudioEnvelopeWindow {
  start: number;
  end: number;
  rms: number;
  isSilence: boolean;
}

export interface ClipCandidate {
  startTime: number;
  endTime: number;
  title: string;
  meta: ClipCandidateMeta;
}

export interface ClipDetectionInput {
  videoDuration: number;
  transcript: TranscriptCue[];
  audioWindows: AudioEnvelopeWindow[];
  sceneChanges: number[];
  faceKeyframes: CropKeyframe[];
  config: AnalysisConfig;
}

const OPENING_PATTERNS = [
  /\?$/,
  /^(how|why|what|when|where|which|who)\b/i,
  /^(here('s| is)|this is|the (biggest|main|real|best|first|secret|reason)|let me|most people|stop|never|always|imagine|listen)\b/i,
];

function computeOverlapRatio(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const interStart = Math.max(aStart, bStart);
  const interEnd = Math.min(aEnd, bEnd);
  if (interEnd <= interStart) return 0;
  const intersection = interEnd - interStart;
  const minLen = Math.min(aEnd - aStart, bEnd - bStart);
  return minLen > 0 ? intersection / minLen : 0;
}

function getTargetWindowBounds(config: AnalysisConfig, videoDuration: number): {
  minDur: number;
  maxDur: number;
  idealDur: number;
} {
  if (videoDuration <= 0) {
    return { minDur: 5, maxDur: 15, idealDur: 10 };
  }
  const ideal =
    config.targetDuration === 'custom'
      ? (config.minDuration + config.maxDuration) / 2
      : config.targetDuration;

  const rawMin =
    config.targetDuration === 'custom'
      ? Math.min(config.minDuration, config.maxDuration)
      : Math.max(8, Math.round(ideal * 0.65));

  const rawMax =
    config.targetDuration === 'custom'
      ? Math.max(config.minDuration, config.maxDuration)
      : Math.max(rawMin + 4, Math.round(ideal * 1.25));

  const minDur = Math.min(rawMin, videoDuration);
  const maxDur = Math.min(rawMax, videoDuration);
  return {
    minDur: Math.max(3, minDur),
    maxDur: Math.max(Math.max(3, minDur), maxDur),
    idealDur: clamp(ideal, Math.max(3, minDur), Math.max(Math.max(3, minDur), maxDur)),
  };
}

function computeAudioStatsForWindow(
  windows: AudioEnvelopeWindow[],
  start: number,
  end: number
): { avgRms: number; peakRms: number; silenceRatio: number } {
  const matching = windows.filter((w) => w.end > start && w.start < end);
  if (matching.length === 0) {
    return { avgRms: 0.15, peakRms: 0.25, silenceRatio: 0.15 };
  }
  let sum = 0;
  let peak = 0;
  let silentCount = 0;
  for (const w of matching) {
    sum += w.rms;
    if (w.rms > peak) peak = w.rms;
    if (w.isSilence) silentCount++;
  }
  return {
    avgRms: sum / matching.length,
    peakRms: peak,
    silenceRatio: silentCount / matching.length,
  };
}

function deriveCandidateTitle(cues: TranscriptCue[], index: number, start: number, end: number): string {
  if (cues.length > 0) {
    const firstSentence = cues[0].text.trim().replace(/\s+/g, ' ');
    if (firstSentence.length > 0) {
      const words = firstSentence.split(' ').slice(0, 7).join(' ');
      return words.length < firstSentence.length ? `${words}…` : words;
    }
  }
  return `Highlight Segment ${index + 1} (${Math.round(start)}s–${Math.round(end)}s)`;
}

/**
 * Deterministic local heuristic clip detector.
 * Scores speech continuity, sentence completion, Q&A / opening hooks,
 * audio activity, silence boundaries, scene changes, and optional face presence.
 */
export function detectCandidateClips(input: ClipDetectionInput): ClipCandidate[] {
  const { videoDuration, transcript, audioWindows, sceneChanges, faceKeyframes, config } = input;
  if (!Number.isFinite(videoDuration) || videoDuration < 3) {
    return [];
  }

  const { minDur, maxDur, idealDur } = getTargetWindowBounds(config, videoDuration);

  // If video is shorter than or nearly equal to minDur, return one full-length clip
  if (videoDuration <= minDur + 1.5) {
    const windowCues = transcript.filter((c) => c.end > 0 && c.start < videoDuration);
    const audioStats = computeAudioStatsForWindow(audioWindows, 0, videoDuration);
    const hasFace = faceKeyframes.length > 0;
    return [
      {
        startTime: 0,
        endTime: Number(videoDuration.toFixed(2)),
        title: deriveCandidateTitle(windowCues, 0, 0, videoDuration),
        meta: {
          score: 82,
          reasons: ['Full-duration source fit', windowCues.length > 0 ? 'Speech coverage' : 'Visual segment'],
          speechDensity: windowCues.length > 0 ? Math.min(1, windowCues.length / 4) : 0,
          audioEnergy: clamp(audioStats.avgRms * 2, 0, 1),
          sceneAligned: true,
          hasFace,
        },
      },
    ];
  }

  const candidates: ClipCandidate[] = [];

  if (transcript.length > 0) {
    // Build speech-anchored candidate windows starting on cue boundaries
    for (let i = 0; i < transcript.length; i++) {
      const startCue = transcript[i];
      let endIdx = i;
      let endTime = startCue.end;

      while (endIdx + 1 < transcript.length) {
        const nextCue = transcript[endIdx + 1];
        const nextSpan = nextCue.end - startCue.start;
        if (nextSpan > maxDur) break;

        // Prefer stopping at sentence completion once past ideal duration
        const currentSpan = endTime - startCue.start;
        const currEndsSentence = /[.!?]$/.test(transcript[endIdx].text.trim());
        const gapToNext = nextCue.start - endTime;
        if (currentSpan >= idealDur * 0.9 && (currEndsSentence || gapToNext > 1.0)) {
          break;
        }
        endIdx++;
        endTime = nextCue.end;
      }

      // Snap window gently to nearby pause/scene boundary if within maxDur
      let clipStart = Math.max(0, startCue.start - 0.35);
      let clipEnd = Math.min(videoDuration, endTime + 0.4);
      let duration = clipEnd - clipStart;

      if (duration < minDur) {
        const needed = minDur - duration;
        clipEnd = Math.min(videoDuration, clipEnd + needed);
        duration = clipEnd - clipStart;
        if (duration < minDur) {
          clipStart = Math.max(0, clipEnd - minDur);
          duration = clipEnd - clipStart;
        }
      }
      if (duration > maxDur) {
        clipEnd = clipStart + maxDur;
        duration = maxDur;
      }

      const windowCues = transcript.slice(i, endIdx + 1);
      const fullText = windowCues.map((c) => c.text.trim()).join(' ');
      const wordCount = fullText ? fullText.split(/\s+/).length : 0;
      const wordsPerSec = duration > 0 ? wordCount / duration : 0;

      let score = 40;
      const reasons: string[] = [];

      // 1. Speech continuity & density (optimal conversational pace ~1.6 - 3.2 words/sec)
      const speechScore = clamp(wordsPerSec / 2.6, 0, 1) * 18;
      score += speechScore;
      if (wordsPerSec >= 1.4) reasons.push('Consistent speech flow');

      // 2. Complete opening & closing sentence structure
      const firstText = windowCues[0]?.text.trim() ?? '';
      const lastText = windowCues[windowCues.length - 1]?.text.trim() ?? '';
      if (OPENING_PATTERNS.some((p) => p.test(firstText))) {
        score += 12;
        reasons.push('Strong opening statement or question');
      }
      if (/[.!?]$/.test(lastText)) {
        score += 8;
        reasons.push('Complete closing sentence');
      }
      if (fullText.includes('?')) {
        score += 6;
        reasons.push('Question-and-answer framing');
      }

      // 3. Audio activity vs dead air
      const audioStats = computeAudioStatsForWindow(audioWindows, clipStart, clipEnd);
      const energyScore = clamp(audioStats.avgRms * 2.4, 0, 1) * 10;
      score += energyScore;
      if (audioStats.silenceRatio > 0.45) {
        score -= 10;
      } else if (audioStats.peakRms > 0.22) {
        reasons.push('Clear vocal energy');
      }

      // 4. Scene boundary alignment
      const nearStartScene = sceneChanges.some((t) => Math.abs(t - clipStart) <= 1.2);
      const nearEndScene = sceneChanges.some((t) => Math.abs(t - clipEnd) <= 1.2);
      const sceneAligned = nearStartScene || nearEndScene;
      if (sceneAligned) {
        score += 6;
        reasons.push('Aligned with scene transition');
      }

      // 5. Duration closeness to user target
      const durDiff = Math.abs(duration - idealDur) / Math.max(1, idealDur);
      score += Math.max(0, 8 * (1 - durDiff));

      // 6. Face detection presence
      const facesInWindow = faceKeyframes.filter((f) => f.time >= clipStart && f.time <= clipEnd);
      const hasFace = facesInWindow.length > 0;
      if (hasFace) {
        score += 5;
        reasons.push('Speaker face detected');
      }

      candidates.push({
        startTime: Number(clipStart.toFixed(2)),
        endTime: Number(clipEnd.toFixed(2)),
        title: deriveCandidateTitle(windowCues, candidates.length, clipStart, clipEnd),
        meta: {
          score: Math.round(clamp(score, 10, 99)),
          reasons: reasons.length > 0 ? reasons.slice(0, 3) : ['Speech segment'],
          speechDensity: Number(clamp(wordsPerSec / 3, 0, 1).toFixed(2)),
          audioEnergy: Number(clamp(audioStats.avgRms * 2.5, 0, 1).toFixed(2)),
          sceneAligned,
          hasFace,
        },
      });
    }
  } else {
    // Non-speech / silent / instrumental fallback: build deterministic windows from scene changes & audio energy
    const anchors = Array.from(
      new Set([
        0,
        ...sceneChanges.filter((t) => t > 1 && t < videoDuration - minDur),
      ])
    ).sort((a, b) => a - b);

    // Ensure regular stride coverage if scene detector returned few cuts
    const stride = Math.max(minDur * 0.75, idealDur * 0.8);
    for (let t = 0; t + minDur <= videoDuration; t += stride) {
      if (!anchors.some((a) => Math.abs(a - t) < minDur * 0.4)) {
        anchors.push(t);
      }
    }
    anchors.sort((a, b) => a - b);

    for (const anchor of anchors) {
      const clipStart = Number(clamp(anchor, 0, Math.max(0, videoDuration - minDur)).toFixed(2));
      const clipEnd = Number(Math.min(videoDuration, clipStart + idealDur).toFixed(2));
      if (clipEnd - clipStart < minDur * 0.85) continue;

      const audioStats = computeAudioStatsForWindow(audioWindows, clipStart, clipEnd);
      const nearScene = sceneChanges.some((s) => Math.abs(s - clipStart) <= 1.0);
      const hasFace = faceKeyframes.some((f) => f.time >= clipStart && f.time <= clipEnd);
      const score = Math.round(
        clamp(
          45 +
            audioStats.avgRms * 40 +
            (nearScene ? 14 : 0) +
            (hasFace ? 8 : 0) -
            audioStats.silenceRatio * 15,
          15,
          95
        )
      );

      const reasons: string[] = [];
      if (nearScene) reasons.push('Scene transition boundary');
      if (audioStats.avgRms > 0.12) reasons.push('Audio activity peak');
      if (hasFace) reasons.push('Visible subject detected');
      if (reasons.length === 0) reasons.push('Visual interval segment');

      candidates.push({
        startTime: clipStart,
        endTime: clipEnd,
        title: deriveCandidateTitle([], candidates.length, clipStart, clipEnd),
        meta: {
          score,
          reasons,
          speechDensity: 0,
          audioEnergy: Number(clamp(audioStats.avgRms * 2.5, 0, 1).toFixed(2)),
          sceneAligned: nearScene,
          hasFace,
        },
      });
    }
  }

  // Sort highest-scoring first and deduplicate excessive overlap
  candidates.sort((a, b) => b.meta.score - a.meta.score);
  const selected: ClipCandidate[] = [];
  const maxOverlap = 0.35;

  for (const cand of candidates) {
    if (selected.length >= config.maxClips) break;
    const overlapsExisting = selected.some(
      (s) => computeOverlapRatio(s.startTime, s.endTime, cand.startTime, cand.endTime) > maxOverlap
    );
    if (!overlapsExisting) {
      selected.push(cand);
    }
  }

  // Re-order chronologically for intuitive timeline review
  return selected.sort((a, b) => a.startTime - b.startTime);
}
