import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDependencyManager, parseSha256Sums } from '../src/services/dependencies/install-tools.js';
import { getToolDisplayInfo } from '../src/services/dependencies/sources.js';

function sha256(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function makeResponse(body, status = 200, headers = {}) {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  return new Response(buffer, {
    status,
    headers: { 'content-length': String(buffer.length), ...headers },
  });
}

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'omen-tools-test-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('getToolDisplayInfo includes source, size, and license for all four tools', () => {
  for (const id of ['ytdlp', 'ffmpeg', 'ffprobe', 'deno']) {
    const info = getToolDisplayInfo(id, 'win32-x64');
    assert.ok(info.label);
    assert.ok(info.sourceLabel);
    assert.ok(info.sizeLabel);
    assert.ok(info.license);
  }
  const macProbe = getToolDisplayInfo('ffprobe', 'darwin-arm64');
  assert.match(macProbe.sourceLabel, /martin-riedl/);
});

test('installAll skips already-installed working tools', async () => {
  await withTempDir(async (dir) => {
    const requestedUrls = [];
    const ytdlpBytes = Buffer.from('ytdlp-bin');
    const denoBytes = Buffer.from('deno-zip');

    const manager = createDependencyManager(dir, {
      platformInfo: { supported: true, os: 'win32', arch: 'x64', key: 'win32-x64', exeSuffix: '.exe' },
      checkVersionImpl: async (binaryPath) => {
        if (binaryPath.endsWith('ffmpeg.exe') || binaryPath.endsWith('ffprobe.exe')) {
          return 'ffmpeg version 7.0';
        }
        try {
          await fs.access(binaryPath);
          return '1.0.0';
        } catch {
          return null;
        }
      },
      extractArchiveImpl: async (_archivePath, outputDir) => {
        await fs.mkdir(outputDir, { recursive: true });
        await fs.writeFile(path.join(outputDir, 'deno.exe'), 'deno-bin');
      },
      fetchImpl: async (url) => {
        requestedUrls.push(url);
        if (url.endsWith('yt-dlp.exe')) return makeResponse(ytdlpBytes);
        if (url.endsWith('SHA2-256SUMS')) return makeResponse(`${sha256(ytdlpBytes)}  yt-dlp.exe\n`);
        if (url.includes('deno') && url.endsWith('.zip')) return makeResponse(denoBytes);
        if (url.endsWith('.sha256sum')) return makeResponse(sha256(denoBytes));
        throw new Error(`Unexpected URL: ${url}`);
      },
    });

    const events = [];
    const result = await manager.installAll((event) => events.push(event));

    assert.equal(result.allInstalled, true);
    assert.deepEqual(result.failedTools, []);
    assert.ok(result.skippedTools.includes('ffmpeg'));
    assert.ok(result.skippedTools.includes('ffprobe'));
    assert.ok(requestedUrls.every((u) => !u.includes('BtbN')));
    assert.ok(events.some((e) => Number.isFinite(e.overallPercent)));
  });
});

test('partial failure keeps working tools and supports retrying only failed ones', async () => {
  await withTempDir(async (dir) => {
    const ytdlpBytes = Buffer.from('ytdlp-bin');
    const ffmpegBytes = Buffer.from('ffmpeg-zip');
    const denoBytes = Buffer.from('deno-zip');
    let failDeno = true;
    const requestedUrls = [];

    const manager = createDependencyManager(dir, {
      platformInfo: { supported: true, os: 'win32', arch: 'x64', key: 'win32-x64', exeSuffix: '.exe' },
      checkVersionImpl: async (binaryPath) => {
        try {
          await fs.access(binaryPath);
          return 'ok 1.0';
        } catch {
          return null;
        }
      },
      extractArchiveImpl: async (archivePath, outputDir) => {
        await fs.mkdir(outputDir, { recursive: true });
        if (archivePath.includes('ffmpeg')) {
          await fs.writeFile(path.join(outputDir, 'ffmpeg.exe'), 'ff');
          await fs.writeFile(path.join(outputDir, 'ffprobe.exe'), 'fp');
        } else {
          await fs.writeFile(path.join(outputDir, 'deno.exe'), 'dn');
        }
      },
      fetchImpl: async (url) => {
        requestedUrls.push(url);
        if (url.endsWith('yt-dlp.exe')) return makeResponse(ytdlpBytes);
        if (url.endsWith('SHA2-256SUMS')) return makeResponse(`${sha256(ytdlpBytes)}  yt-dlp.exe\n`);
        if (url.includes('ffmpeg-master-latest-win64-gpl.zip')) return makeResponse(ffmpegBytes);
        if (url.endsWith('checksums.sha256')) return makeResponse(`${sha256(ffmpegBytes)}  ffmpeg-master-latest-win64-gpl.zip\n`);
        if (url.includes('deno') && url.endsWith('.zip')) {
          if (failDeno) return makeResponse('server error', 500);
          return makeResponse(denoBytes);
        }
        if (url.endsWith('.sha256sum')) return makeResponse(sha256(denoBytes));
        throw new Error(`Unexpected URL: ${url}`);
      },
    });

    const first = await manager.installAll(() => {});
    assert.equal(first.allInstalled, false);
    assert.deepEqual(first.failedTools, ['deno']);
    assert.equal(first.results.ytdlp.status, 'installed');
    assert.equal(first.results.ffmpeg.status, 'installed');
    assert.equal(first.results.ffprobe.status, 'installed');

    // Retry only the failed tool; previously installed tools must not be re-downloaded.
    requestedUrls.length = 0;
    failDeno = false;
    const second = await manager.installAll(() => {}, { tools: first.failedTools });
    assert.equal(second.allInstalled, true);
    assert.deepEqual(second.failedTools, []);
    assert.ok(requestedUrls.every((u) => u.includes('deno')));
  });
});

test('SHA-256 mismatch rejects tool without installing it', async () => {
  await withTempDir(async (dir) => {
    const manager = createDependencyManager(dir, {
      platformInfo: { supported: true, os: 'win32', arch: 'x64', key: 'win32-x64', exeSuffix: '.exe' },
      checkVersionImpl: async () => null,
      fetchImpl: async (url) => {
        if (url.endsWith('yt-dlp.exe')) return makeResponse(Buffer.from('bad-bytes'));
        if (url.endsWith('SHA2-256SUMS')) return makeResponse(`${'a'.repeat(64)}  yt-dlp.exe\n`);
        return makeResponse('not found', 404);
      },
    });

    const result = await manager.installAll(() => {}, { tools: ['ytdlp'] });
    assert.deepEqual(result.failedTools, ['ytdlp']);
    assert.match(result.results.ytdlp.error, /Checksum mismatch/i);
    await assert.rejects(() => fs.access(manager.getPaths().ytdlp));
  });
});

test('AbortSignal cancels installation cleanly and keeps tools already installed', async () => {
  await withTempDir(async (dir) => {
    const controller = new AbortController();
    const ytdlpBytes = Buffer.from('ytdlp-bin');

    const manager = createDependencyManager(dir, {
      platformInfo: { supported: true, os: 'win32', arch: 'x64', key: 'win32-x64', exeSuffix: '.exe' },
      checkVersionImpl: async (binaryPath) => {
        try {
          await fs.access(binaryPath);
          return 'ok 1.0';
        } catch {
          return null;
        }
      },
      fetchImpl: async (url) => {
        if (url.endsWith('yt-dlp.exe')) return makeResponse(ytdlpBytes);
        if (url.endsWith('SHA2-256SUMS')) {
          controller.abort();
          return makeResponse(`${sha256(ytdlpBytes)}  yt-dlp.exe\n`);
        }
        throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      },
    });

    const result = await manager.installAll(() => {}, { signal: controller.signal });
    assert.equal(result.cancelled, true);
    assert.equal(result.failedTools.length, 0);
  });
});

test('parseSha256Sums parses real Deno Windows Get-FileHash fixture strictly', async () => {
  const fixturePath = path.resolve('tests/fixtures/deno-x86_64-pc-windows-msvc.zip.sha256sum');
  const content = await fs.readFile(fixturePath, 'utf8');

  assert.equal(
    parseSha256Sums(content, 'deno-x86_64-pc-windows-msvc.zip'),
    'a450f28de01bcad49005eb4a1963883e871c19a0a1f642292882e5d079f3482d'
  );
  // Strict: wrong filename must not match.
  assert.equal(parseSha256Sums(content, 'other-file.zip'), null);

  // Strict: non-SHA256 algorithms must be rejected.
  const md5Text = [
    'Algorithm : MD5',
    `Hash      : ${'a'.repeat(64)}`,
    'Path      : C:\\a\\deno-x86_64-pc-windows-msvc.zip',
  ].join('\r\n');
  assert.equal(parseSha256Sums(md5Text, 'deno-x86_64-pc-windows-msvc.zip'), null);

  // Strict: short/invalid hash must be rejected.
  const shortHashText = [
    'Algorithm : SHA256',
    'Hash      : ABCD1234',
    'Path      : C:\\a\\deno-x86_64-pc-windows-msvc.zip',
  ].join('\r\n');
  assert.equal(parseSha256Sums(shortHashText, 'deno-x86_64-pc-windows-msvc.zip'), null);
});
