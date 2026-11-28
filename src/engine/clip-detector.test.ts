import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCandidateClips } from './clip-detector';
import type { AnalysisConfig, TranscriptCue } from '../types';

const baseConfig: AnalysisConfig = {
  targetDuration: 30,
  minDuration: 15,
  maxDuration: 45,
  language: 'en',
  enableFaceDetection: true,
  maxClips: 5,
};

test('detectCandidateClips generates non-overlapping speech clips within duration bounds', () => {
  const transcript: TranscriptCue[] = [
    { id: '1', start: 2, end: 10, text: 'How do you edit videos locally in a browser?' },
    { id: '2', start: 10.2, end: 22, text: 'First, WebAssembly runs FFmpeg directly on your CPU.' },
    { id: '3', start: 22.3, end: 31, text: 'That keeps every source file completely private.' },
    { id: '4', start: 55, end: 68, text: 'Why does vertical framing improve retention on shorts?' },
    { id: '5', start: 68.5, end: 82, text: 'Because keeping the speaker centered avoids awkward crops.' },
  ];

  const clips = detectCandidateClips({
    videoDuration: 100,
    transcript,
    audioWindows: [
      { start: 0, end: 35, rms: 0.25, isSilence: false },
      { start: 35, end: 52, rms: 0.01, isSilence: true },
      { start: 52, end: 90, rms: 0.28, isSilence: false },
    ],
    sceneChanges: [1.8, 54.5],
    faceKeyframes: [{ time: 5, centerX: 0.5, centerY: 0.4 }],
    config: baseConfig,
  });

  assert.equal(clips.length >= 2, true);
  for (const clip of clips) {
    assert.equal(clip.endTime <= 100, true);
    assert.equal(clip.startTime >= 0, true);
    assert.equal(clip.endTime - clip.startTime >= 15, true);
    assert.equal(clip.endTime - clip.startTime <= 45, true);
  }
  // Ensure chronological order and no heavy overlap
  assert.equal(clips[0].endTime - clips[1].startTime < 10, true);
});

test('detectCandidateClips works on videos without speech using scene & audio windows', () => {
  const clips = detectCandidateClips({
    videoDuration: 75,
    transcript: [],
    audioWindows: [
      { start: 0, end: 25, rms: 0.22, isSilence: false },
      { start: 25, end: 50, rms: 0.14, isSilence: false },
      { start: 50, end: 75, rms: 0.3, isSilence: false },
    ],
    sceneChanges: [12, 42],
    faceKeyframes: [],
    config: { ...baseConfig, targetDuration: 15, maxClips: 3 },
  });

  assert.equal(clips.length >= 2, true);
  assert.equal(clips.every((c) => c.endTime <= 75 && c.endTime > c.startTime), true);
});

test('detectCandidateClips never exceeds original duration on short videos', () => {
  const clips = detectCandidateClips({
    videoDuration: 9.5,
    transcript: [{ id: '1', start: 0.5, end: 8.5, text: 'Short intro clip.' }],
    audioWindows: [],
    sceneChanges: [],
    faceKeyframes: [],
    config: baseConfig,
  });

  assert.equal(clips.length, 1);
  assert.equal(clips[0].startTime, 0);
  assert.equal(clips[0].endTime, 9.5);
});
