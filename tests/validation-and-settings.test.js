import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { validateMediaUrl, DOWNLOAD_STATUS } from '../src/shared/constants.js';
import { sanitizeSettings } from '../src/services/storage/settings-store.js';
import { markInterruptedItems } from '../src/services/storage/history-store.js';
import { detectPlatform } from '../src/services/dependencies/platform.js';
import { parseSha256Sums } from '../src/services/dependencies/install-tools.js';
import { normalizeSingleMedia } from '../src/services/downloader/inspect-media.js';

test('validateMediaUrl allows http/https and rejects unsafe schemes', () => {
  assert.equal(validateMediaUrl('https://example.com/v').valid, true);
  assert.equal(validateMediaUrl('http://example.com/v').valid, true);
  assert.equal(validateMediaUrl('javascript:alert(1)').valid, false);
  assert.equal(validateMediaUrl('file:///C:/secret.txt').valid, false);
  assert.equal(validateMediaUrl('   ').valid, false);
});

test('sanitizeSettings clamps concurrency and rejects unknown enum values', () => {
  const result = sanitizeSettings(
    {
      defaultQuality: '99999',
      defaultAudioFormat: 'bogus',
      maxConcurrentDownloads: 99,
      downloadFolder: 'C:\\Videos',
    },
    'C:\\Downloads'
  );
  assert.equal(result.defaultQuality, 'best');
  assert.equal(result.defaultAudioFormat, 'mp3');
  assert.equal(result.maxConcurrentDownloads, 5);
  assert.equal(result.downloadFolder, 'C:\\Videos');
});

test('markInterruptedItems marks active jobs as failed on restart', () => {
  const cleaned = markInterruptedItems([
    { id: '1', status: DOWNLOAD_STATUS.DOWNLOADING },
    { id: '2', status: DOWNLOAD_STATUS.COMPLETED },
    { id: '3', status: DOWNLOAD_STATUS.QUEUED },
  ]);
  assert.equal(cleaned[0].status, DOWNLOAD_STATUS.FAILED);
  assert.equal(cleaned[1].status, DOWNLOAD_STATUS.COMPLETED);
  assert.equal(cleaned[2].status, DOWNLOAD_STATUS.FAILED);
});

test('detectPlatform rejects 32-bit architectures', () => {
  assert.equal(detectPlatform('win32', 'x64').supported, true);
  assert.equal(detectPlatform('darwin', 'arm64').supported, true);
  assert.equal(detectPlatform('win32', 'ia32').supported, false);
  assert.equal(detectPlatform('linux', 'arm').supported, false);
});

test('parseSha256Sums handles multi-line and single-hash checksum files', () => {
  const hashA = 'a'.repeat(64);
  const hashB = 'b'.repeat(64);
  const sums = `${hashA}  yt-dlp_linux\n${hashB} *yt-dlp.exe\n`;
  assert.equal(parseSha256Sums(sums, 'yt-dlp.exe'), hashB);
  assert.equal(parseSha256Sums(`${hashA}\n`, 'deno.zip'), hashA);
  assert.equal(parseSha256Sums(sums, 'missing.zip'), null);
});

test('normalizeSingleMedia extracts heights, codecs, and subtitles from fixture', async () => {
  const raw = JSON.parse(await fs.readFile(path.resolve('tests/fixtures/ytdlp-video.json'), 'utf8'));
  const normalized = normalizeSingleMedia(raw, 'https://example.com/watch?v=abc123');

  assert.equal(normalized.kind, 'video');
  assert.deepEqual(normalized.heights, [1080]);
  assert.equal(normalized.subtitles.manual[0].code, 'en');
  assert.equal(normalized.subtitles.auto[0].code, 'fr');
  assert.equal(normalized.thumbnail, 'https://example.com/thumb.jpg');
});
