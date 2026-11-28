import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapYouTubeErrorCode,
  parseEmbedSourceUrl,
  parseTimestampInput,
  validateClipSelectionRange,
} from './embed-parser.ts';

test('parseEmbedSourceUrl parses standard, short, shorts, and timestamped YouTube URLs', () => {
  const watch = parseEmbedSourceUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m15s');
  assert.equal(watch.valid, true);
  assert.equal(watch.provider, 'youtube');
  assert.equal(watch.videoId, 'dQw4w9WgXcQ');
  assert.equal(watch.initialStartSec, 75);
  assert.equal(watch.supportsApiControls, true);

  const shortUrl = parseEmbedSourceUrl('https://youtu.be/dQw4w9WgXcQ?t=45');
  assert.equal(shortUrl.valid, true);
  assert.equal(shortUrl.videoId, 'dQw4w9WgXcQ');
  assert.equal(shortUrl.initialStartSec, 45);

  const shortsUrl = parseEmbedSourceUrl('https://www.youtube.com/shorts/abcdefghijk');
  assert.equal(shortsUrl.valid, true);
  assert.equal(shortsUrl.videoId, 'abcdefghijk');
});

test('parseEmbedSourceUrl parses Vimeo, Dailymotion, and Loom URLs', () => {
  const vimeo = parseEmbedSourceUrl('https://vimeo.com/76979871');
  assert.equal(vimeo.valid, true);
  assert.equal(vimeo.provider, 'vimeo');
  assert.equal(vimeo.videoId, '76979871');

  const dm = parseEmbedSourceUrl('https://www.dailymotion.com/video/x8abcde_sample-title');
  assert.equal(dm.valid, true);
  assert.equal(dm.provider, 'dailymotion');
  assert.equal(dm.videoId, 'x8abcde');

  const loom = parseEmbedSourceUrl('https://www.loom.com/share/1234567890abcdef1234567890abcdef');
  assert.equal(loom.valid, true);
  assert.equal(loom.provider, 'loom');
});

test('parseEmbedSourceUrl rejects invalid URLs, direct video links, and unsupported DRM/social sites', () => {
  assert.equal(parseEmbedSourceUrl('not a url').valid, false);
  assert.equal(parseEmbedSourceUrl('javascript:alert(1)').valid, false);

  const mp4 = parseEmbedSourceUrl('https://cdn.example.com/demo.mp4');
  assert.equal(mp4.valid, false);
  assert.equal(mp4.isDirectVideoHint, true);

  const tiktok = parseEmbedSourceUrl('https://www.tiktok.com/@user/video/123456789');
  assert.equal(tiktok.valid, false);
  assert.equal(tiktok.unsupportedPlatform, 'TikTok');

  const netflix = parseEmbedSourceUrl('https://www.netflix.com/watch/80000000');
  assert.equal(netflix.valid, false);
  assert.equal(netflix.unsupportedPlatform, 'DRM Streaming Platform');

  const invalidYt = parseEmbedSourceUrl('https://www.youtube.com/watch?v=short');
  assert.equal(invalidYt.valid, false);
});

test('mapYouTubeErrorCode explains disabled embedding on 101 and 150', () => {
  assert.match(mapYouTubeErrorCode(101), /disabled/i);
  assert.match(mapYouTubeErrorCode(150), /disabled/i);
  assert.match(mapYouTubeErrorCode(100), /not found|private/i);
});

test('parseTimestampInput and validateClipSelectionRange validate MM:SS, HH:MM:SS, and bounds', () => {
  assert.equal(parseTimestampInput('01:30'), 90);
  assert.equal(parseTimestampInput('1:02:05'), 3725);
  assert.equal(parseTimestampInput('42'), 42);
  assert.equal(parseTimestampInput('01:75'), null);
  assert.equal(parseTimestampInput('abc'), null);

  assert.equal(validateClipSelectionRange(15, 45, 120).valid, true);
  assert.equal(validateClipSelectionRange(15, 45, 120).duration, 30);
  assert.equal(validateClipSelectionRange(-1, 20, 120).valid, false);
  assert.equal(validateClipSelectionRange(30, 30, 120).valid, false);
  assert.equal(validateClipSelectionRange(30, 30.5, 120).valid, false);
  assert.equal(validateClipSelectionRange(10, 150, 120).valid, false);
});
