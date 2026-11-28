import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORS_BLOCKED_MESSAGE,
  detectUnsupportedPlatform,
  extractFilenameFromHeadersAndUrl,
  validateFetchedMediaHeaders,
  validateVideoImportUrl,
} from './url-importer';

test('validateVideoImportUrl accepts valid HTTP/HTTPS direct video URLs', () => {
  const res = validateVideoImportUrl('  https://cdn.example.com/media/interview.mp4?token=123  ');
  assert.equal(res.valid, true);
  assert.equal(res.normalizedUrl, 'https://cdn.example.com/media/interview.mp4?token=123');
});

test('validateVideoImportUrl rejects non-HTTP executable or local protocols', () => {
  for (const bad of ['javascript:alert(1)', 'data:video/mp4;base64,AAA', 'file:///etc/passwd', 'ftp://host/v.mp4']) {
    const res = validateVideoImportUrl(bad);
    assert.equal(res.valid, false, `Expected ${bad} to be rejected`);
    assert.ok(res.error);
  }
});

test('detectUnsupportedPlatform and validateVideoImportUrl block social media page URLs cleanly', () => {
  const socialUrls = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.instagram.com/reel/ABC123/',
    'https://www.tiktok.com/@creator/video/123456',
    'https://www.facebook.com/watch/?v=12345',
    'https://fb.watch/xyz/',
  ];
  for (const url of socialUrls) {
    const res = validateVideoImportUrl(url);
    assert.equal(res.valid, false, `Expected ${url} to be flagged unsupported`);
    assert.ok(res.unsupportedPlatform);
  }
  assert.equal(detectUnsupportedPlatform('cdn.mybucket.example'), null);
});

test('extractFilenameFromHeadersAndUrl honors Content-Disposition and falls back cleanly', () => {
  assert.equal(
    extractFilenameFromHeadersAndUrl('attachment; filename="keynote_2026.mov"', 'https://a.test/download', 'video/quicktime'),
    'keynote_2026.mov'
  );
  assert.equal(
    extractFilenameFromHeadersAndUrl(null, 'https://cdn.example.com/files/clip%20one.webm', 'application/octet-stream'),
    'clip one.webm'
  );
  assert.ok(
    extractFilenameFromHeadersAndUrl(null, 'https://cdn.example.com/stream', 'video/webm').endsWith('.webm')
  );
});

test('validateFetchedMediaHeaders validates HTTP status, redirects, size limits, and generic MIME types', () => {
  const okGeneric = validateFetchedMediaHeaders({
    finalUrl: 'https://cdn.example.com/assets/demo.mp4',
    status: 200,
    ok: true,
    contentType: 'application/octet-stream',
    contentLength: 1024 * 1024,
    maxSizeBytes: 50 * 1024 * 1024,
    fileName: 'demo.mp4',
  });
  assert.equal(okGeneric.ok, true);
  assert.equal(okGeneric.resolvedMime, 'video/mp4');

  const htmlRedirect = validateFetchedMediaHeaders({
    finalUrl: 'https://example.com/login',
    status: 200,
    ok: true,
    contentType: 'text/html; charset=utf-8',
    contentLength: 4000,
    maxSizeBytes: 50 * 1024 * 1024,
    fileName: 'remote.mp4',
  });
  assert.equal(htmlRedirect.ok, false);

  const socialRedirect = validateFetchedMediaHeaders({
    finalUrl: 'https://www.youtube.com/watch?v=123',
    status: 200,
    ok: true,
    contentType: 'video/mp4',
    contentLength: 1000,
    maxSizeBytes: 50 * 1024 * 1024,
    fileName: 'remote.mp4',
  });
  assert.equal(socialRedirect.ok, false);

  const tooLarge = validateFetchedMediaHeaders({
    finalUrl: 'https://cdn.example.com/big.mp4',
    status: 200,
    ok: true,
    contentType: 'video/mp4',
    contentLength: 100 * 1024 * 1024,
    maxSizeBytes: 50 * 1024 * 1024,
    fileName: 'big.mp4',
  });
  assert.equal(tooLarge.ok, false);
  assert.equal(
    CORS_BLOCKED_MESSAGE,
    'This video host does not allow browser access. Download the video and upload it directly.'
  );
});
