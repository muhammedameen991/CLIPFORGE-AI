import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNewProjectRecord,
  DEFAULT_SETTINGS,
  detectBrowserCapabilities,
} from './database';

test('createNewProjectRecord initializes valid defaults from AppSettings', () => {
  const proj = createNewProjectRecord('Product Demo Edit', {
    ...DEFAULT_SETTINGS,
    defaultClipDuration: 45,
    defaultResolution: '720p',
    lowMemoryMode: true,
  });

  assert.equal(proj.title, 'Product Demo Edit');
  assert.equal(proj.analysisConfig.targetDuration, 45);
  assert.equal(proj.analysisConfig.maxClips, 4);
  assert.equal(proj.exportConfig.resolution, '720p');
  assert.equal(proj.exportConfig.quality, 'draft');
  assert.deepEqual(proj.clips, []);
});

test('detectBrowserCapabilities returns boolean flags safely in Node or Browser', () => {
  const caps = detectBrowserCapabilities();
  assert.equal(typeof caps.webAssembly, 'boolean');
  assert.equal(typeof caps.indexedDB, 'boolean');
  assert.equal(typeof caps.mediaRecorder, 'boolean');
});
