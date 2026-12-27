import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  classifyYtDlpError,
  createLineBuffer,
  detectPostProcessStage,
  detectStreamStep,
  formatBytes,
  formatEta,
  parseProgressLine,
} from '../src/services/downloader/parse-progress.js';
import {
  formatDownloadDetails,
  formatProgressLabel,
  formatRowStatusLabel,
} from '../src/renderer/js/ui-helpers.js';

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
  assert.equal(parsed[2].status, 'finished');
  assert.equal(parsed[3].kind, 'stage');
  assert.equal(parsed[3].stepLabel, 'Merging');
  assert.equal(parsed[4].kind, 'filepath');
  assert.equal(parsed[4].filePath, 'C:\\Users\\Hp\\Downloads\\sample.mp4');
});

test('detects Video, Audio, and post-processing step labels accurately', () => {
  assert.equal(detectStreamStep('avc1.640028', 'none'), 'Video');
  assert.equal(detectStreamStep('none', 'mp4a.40.2'), 'Audio');
  assert.equal(detectStreamStep('avc1.640028', 'mp4a.40.2'), 'Video');
  assert.equal(detectStreamStep('', ''), '');

  const videoLine = parseProgressLine('OMEN_PROGRESS|downloading|100|200|NA|50|2|50%|avc1.640028|none');
  const audioLine = parseProgressLine('OMEN_PROGRESS|downloading|50|100|NA|25|2|50%|none|mp4a.40.2');
  assert.equal(videoLine.stepLabel, 'Video');
  assert.equal(audioLine.stepLabel, 'Audio');

  assert.equal(detectPostProcessStage('[Merger] Merging formats into "out.mp4"'), 'Merging');
  assert.equal(detectPostProcessStage('[ExtractAudio] Destination: out.mp3'), 'Converting');
  assert.equal(detectPostProcessStage('[EmbedSubtitle] Embedding subtitles'), 'Embedding subtitles');
});

test('keeps unknown progress values null and formats them as Calculating...', () => {
  const unknown = parseProgressLine('OMEN_PROGRESS|downloading|NA|NA|NA|NA|NA|NA|avc1|none');
  assert.equal(unknown.percent, null);
  assert.equal(unknown.downloadedBytes, null);
  assert.equal(unknown.totalBytes, null);
  assert.equal(unknown.speedText, '');
  assert.equal(unknown.etaText, '');

  assert.equal(formatProgressLabel({ status: 'downloading', percent: null }), 'Calculating...');
  assert.equal(formatProgressLabel({ status: 'downloading', percent: 42.6 }), '43%');
  assert.equal(formatProgressLabel({ status: 'processing' }), 'Processing...');
  assert.equal(formatRowStatusLabel({ status: 'downloading', stepLabel: 'Audio' }), 'Audio');
  assert.equal(formatRowStatusLabel({ status: 'processing', stepLabel: 'Merging' }), 'Merging');

  assert.equal(
    formatDownloadDetails({ status: 'downloading' }),
    'Calculating... · Calculating... · Calculating...'
  );
  assert.equal(
    formatDownloadDetails({
      status: 'downloading',
      speedText: '2.0 MB/s',
      downloadedBytes: 5 * 1024 * 1024,
      totalBytes: 10 * 1024 * 1024,
      etaText: '0:03',
    }),
    '2.0 MB/s · 5.0 MB / 10 MB · 0:03 left'
  );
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
