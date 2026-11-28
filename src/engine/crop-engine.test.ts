import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSourceCropRect,
  getOutputDimensions,
  sampleCropAnchor,
  smoothFaceKeyframes,
} from './crop-engine';
import type { CropConfig } from '../types';

test('getOutputDimensions returns standard export dimensions', () => {
  assert.deepEqual(getOutputDimensions('9:16', '1080p'), { width: 1080, height: 1920 });
  assert.deepEqual(getOutputDimensions('9:16', '720p'), { width: 720, height: 1280 });
  assert.deepEqual(getOutputDimensions('1:1', '1080p'), { width: 1080, height: 1080 });
  assert.deepEqual(getOutputDimensions('16:9', '720p'), { width: 1280, height: 720 });
});

test('computeSourceCropRect crops 16:9 source cleanly to 9:16 center', () => {
  const rect = computeSourceCropRect(1920, 1080, '9:16', 0.5, 0.5, 1);
  assert.equal(rect.sh, 1080);
  assert.equal(rect.sw, 608); // Math.round(1080 * 9 / 16) = 608
  assert.equal(rect.sy, 0);
  assert.equal(rect.sx, 656); // (1920 - 608) / 2
});

test('computeSourceCropRect clamps anchor near edges within bounds', () => {
  const rect = computeSourceCropRect(1920, 1080, '9:16', 0.99, 0.5, 1);
  assert.equal(rect.sx + rect.sw <= 1920, true);
  assert.equal(rect.sx >= 0, true);

  const leftRect = computeSourceCropRect(1920, 1080, '9:16', 0.01, 0.5, 1);
  assert.equal(leftRect.sx, 0);
});

test('smoothFaceKeyframes dampens sudden jumps and sampleCropAnchor interpolates', () => {
  const raw = [
    { time: 0, centerX: 0.2, centerY: 0.5 },
    { time: 1, centerX: 0.9, centerY: 0.5 },
  ];
  const smoothed = smoothFaceKeyframes(raw, 0.3, 0.25);
  assert.equal(smoothed.length, 2);
  // Clamped jump <= 0.25 from 0.2 -> <= 0.45
  assert.equal(smoothed[1].centerX <= 0.450001, true);

  const crop: CropConfig = {
    mode: 'face-focus',
    manualX: 0.5,
    manualY: 0.5,
    zoom: 1,
    backgroundColor: '#090B10',
    faceKeyframes: smoothed,
  };
  const mid = sampleCropAnchor(crop, 0.5);
  assert.equal(mid.centerX > 0.2 && mid.centerX < smoothed[1].centerX, true);
});

test('sampleCropAnchor falls back to center when no face keyframes exist', () => {
  const crop: CropConfig = {
    mode: 'face-focus',
    manualX: 0.8,
    manualY: 0.3,
    zoom: 1,
    backgroundColor: '#090B10',
    faceKeyframes: [],
  };
  assert.deepEqual(sampleCropAnchor(crop, 4.2), { centerX: 0.5, centerY: 0.5 });
});
