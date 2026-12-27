import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDownloadArguments,
  getCompatibilityInfo,
  sanitizeSubLang,
} from '../src/services/downloader/build-arguments.js';

const TOOL_PATHS = {
  ffmpegDir: 'C:\\omen\\tools',
  denoPath: 'C:\\omen\\tools\\deno.exe',
};

test('builds safe video download arguments with -- before URL and explicit tools', () => {
  const args = buildDownloadArguments(
    {
      url: 'https://example.com/video',
      type: 'video',
      outputFolder: 'C:\\Downloads',
      quality: '1080',
      format: 'mp4',
      codec: 'h264',
    },
    TOOL_PATHS
  );

  assert.ok(args.includes('--ignore-config'));
  assert.ok(args.includes('--progress'));
  assert.ok(args.includes('--no-quiet'));
  assert.ok(args.includes('--no-overwrites'));
  assert.ok(args.includes('--ffmpeg-location'));
  assert.ok(args.includes('--js-runtimes'));
  assert.ok(args.includes('deno:C:\\omen\\tools\\deno.exe'));
  assert.equal(args.at(-2), '--');
  assert.equal(args.at(-1), 'https://example.com/video');
  assert.ok(args.includes('--merge-output-format'));
  assert.ok(args.includes('mp4'));
  const formatIdx = args.indexOf('-f');
  assert.match(args[formatIdx + 1], /height<=1080/);
  assert.match(args[formatIdx + 1], /avc1/);
});

test('builds audio extraction arguments', () => {
  const args = buildDownloadArguments(
    {
      url: 'https://example.com/audio',
      type: 'audio',
      outputFolder: 'C:\\Downloads',
      audioFormat: 'mp3',
      audioQuality: '320',
    },
    TOOL_PATHS
  );

  assert.ok(args.includes('-x'));
  assert.ok(args.includes('--audio-format'));
  assert.ok(args.includes('mp3'));
  assert.ok(args.includes('--audio-quality'));
  assert.ok(args.includes('320K'));
});

test('builds subtitle-only arguments and sanitizes subtitle language', () => {
  const args = buildDownloadArguments(
    {
      url: 'https://example.com/sub',
      type: 'subtitles',
      outputFolder: 'C:\\Downloads',
      subtitleFormat: 'srt',
      subtitleSource: 'auto',
      subtitleLang: 'en; rm -rf /',
    },
    TOOL_PATHS
  );

  assert.ok(args.includes('--skip-download'));
  assert.ok(args.includes('--write-auto-subs'));
  assert.ok(args.includes('--convert-subs'));
  assert.equal(sanitizeSubLang('en; rm -rf /'), 'enrm-rf');
});

test('skips subtitle embedding for WebM and warns on incompatible codec/container', () => {
  const args = buildDownloadArguments(
    {
      url: 'https://example.com/webm',
      type: 'video',
      outputFolder: 'C:\\Downloads',
      format: 'webm',
      includeSubtitles: true,
    },
    TOOL_PATHS
  );
  assert.ok(!args.includes('--embed-subs'));

  const compat = getCompatibilityInfo(
    [{ vcodec: 'avc1.640028', height: 1080 }],
    'webm',
    'h264'
  );
  assert.equal(compat.subtitleEmbedSupported, false);
  assert.ok(compat.warning.includes('WebM'));
  assert.equal(compat.needsReencode, false);
});

test('rejects invalid or non-http URLs', () => {
  assert.throws(() =>
    buildDownloadArguments({ url: 'file:///etc/passwd', outputFolder: 'C:\\Downloads' })
  );
  assert.throws(() =>
    buildDownloadArguments({ url: 'not-a-url', outputFolder: 'C:\\Downloads' })
  );
});
