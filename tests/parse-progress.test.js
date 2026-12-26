import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  classifyYtDlpError,
  createLineBuffer,
  formatBytes,
  formatEta,
  parseProgressLine,
} from '../src/services/downloader/parse-progress.js';

test('line buffer handles partial chunks split mid-line', () => {
  const lines = [];
  const buffer = createLineBuffer((line) => lines.push(line));

  buffer.push('OMEN_PROGRESS|down');
  buffer.push('loading|10|100|NA|50|2|10%\n[Mer');
  buffer.push('ger] Merging\r\nOMEN_FILE|C:\\out.mp4');
  buffer.flush();

  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'OMEN_PROGRESS|downloading|10|100|NA|50|2|10%');
  assert.equal(lines[1], '[Merger] Merging');
  assert.equal(lines[2], 'OMEN_FILE|C:\\out.mp4');
});

test('parses saved fixture progress, stage, and final file path', async () => {
  const fixturePath = path.resolve('tests/fixtures/ytdlp-progress.txt');
  const content = await fs.readFile(fixturePath, 'utf8');
  const parsed = content
    .split(/\r?\n/)
    .map((line) => parseProgressLine(line.trim()))
    .filter(Boolean);

  assert.equal(parsed.length, 5);
  assert.equal(parsed[0].kind, 'progress');
  assert.equal(parsed[0].percent, 50);
  assert.equal(parsed[0].speedText, '1.0 MB/s');
  assert.equal(parsed[0].etaText, '0:05');
  assert.equal(parsed[2].status, 'processing');
  assert.equal(parsed[3].kind, 'stage');
  assert.equal(parsed[4].kind, 'filepath');
  assert.equal(parsed[4].filePath, 'C:\\Users\\Hp\\Downloads\\sample.mp4');
});

test('formats bytes, ETA, and classifies common yt-dlp errors', () => {
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatEta(65), '1:05');
  assert.equal(formatEta(3661), '1:01:01');
  assert.equal(classifyYtDlpError('ERROR: Unsupported URL: https://x.test'), 'UNSUPPORTED_URL');
  assert.equal(classifyYtDlpError('ERROR: Video unavailable'), 'UNAVAILABLE');
  assert.equal(classifyYtDlpError('ERROR: No space left on device'), 'DISK_FULL');
  assert.equal(classifyYtDlpError('ERROR: Permission denied'), 'PERMISSION_DENIED');
  assert.equal(classifyYtDlpError('ERROR: This video is DRM protected'), 'DRM_PROTECTED');
});
