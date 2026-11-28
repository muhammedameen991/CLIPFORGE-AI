import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cuesToSrt,
  cuesToVtt,
  getSubtitleTemplate,
  sliceCuesForClip,
  SUBTITLE_TEMPLATES,
  wrapCaptionLines,
} from './subtitle-engine';
import type { TranscriptCue } from '../types';

test('wrapCaptionLines respects maxCharsPerLine without splitting words', () => {
  const lines = wrapCaptionLines('Turn long videos into short clips locally', 16);
  assert.deepEqual(lines, [
    'Turn long videos',
    'into short clips',
    'locally',
  ]);
});

test('sliceCuesForClip clamps and optionally shifts timestamps to clip start', () => {
  const cues: TranscriptCue[] = [
    { id: '1', start: 8, end: 12, text: 'First overlapping cue' },
    { id: '2', start: 13, end: 18, text: 'Middle cue' },
    { id: '3', start: 25, end: 30, text: 'Outside cue' },
  ];

  const sliced = sliceCuesForClip(cues, 10, 20, true);
  assert.equal(sliced.length, 2);
  assert.equal(sliced[0].start, 0);
  assert.equal(sliced[0].end, 2);
  assert.equal(sliced[1].start, 3);
  assert.equal(sliced[1].end, 8);
});

test('SRT and VTT exporters preserve timestamps accurately', () => {
  const cues: TranscriptCue[] = [
    { id: '1', start: 1.5, end: 4.25, text: 'Hello world from FreeClipMaker' },
  ];
  const srt = cuesToSrt(cues, 40);
  assert.match(srt, /00:00:01,500 --> 00:00:04,250/);
  assert.match(srt, /Hello world from FreeClipMaker/);

  const vtt = cuesToVtt(cues, 40);
  assert.match(vtt, /^WEBVTT/);
  assert.match(vtt, /00:00:01\.500 --> 00:00:04\.250/);
});

test('all 8 subtitle templates are available', () => {
  assert.equal(SUBTITLE_TEMPLATES.length, 8);
  const karaoke = getSubtitleTemplate('karaoke-highlight');
  assert.equal(karaoke.wordHighlight, true);
});
