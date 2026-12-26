// Calls yt-dlp with -J to inspect a single link or --flat-playlist to inspect a playlist fast.

import { spawn } from 'node:child_process';
import { formatFriendlyError, validateMediaUrl } from '../../shared/constants.js';
import { buildBaseToolArgs } from './build-arguments.js';
import { classifyYtDlpError } from './parse-progress.js';

export async function inspectMedia(rawUrl, toolPaths) {
  const check = validateMediaUrl(rawUrl);
  if (!check.valid) {
    const err = new Error(check.error);
    err.code = 'INVALID_URL';
    throw err;
  }

  if (!toolPaths?.ytdlp) {
    const err = new Error(formatFriendlyError('MISSING_TOOLS'));
    err.code = 'MISSING_TOOLS';
    throw err;
  }

  const args = [
    ...buildBaseToolArgs({
      ffmpegDir: toolPaths.ffmpegDir,
      denoPath: toolPaths.deno,
    }),
    '-J',
    '--flat-playlist',
    '--',
    check.url,
  ];

  const rawJson = await runInspectProcess(toolPaths.ytdlp, args);
  const parsed = JSON.parse(rawJson);

  if (parsed._type === 'playlist' && Array.isArray(parsed.entries)) {
    return normalizePlaylist(parsed, check.url);
  }

  return normalizeSingleMedia(parsed, check.url);
}

export function normalizePlaylist(data, sourceUrl) {
  const entries = (data.entries || [])
    .filter((entry) => entry && (entry.url || entry.id))
    .map((entry, index) => ({
      index: index + 1,
      id: entry.id || `item-${index + 1}`,
      title: entry.title || `Item ${index + 1}`,
      channel: entry.uploader || entry.channel || data.uploader || '',
      duration: Number.isFinite(entry.duration) ? entry.duration : null,
      thumbnail: pickHttpsThumbnail(entry),
      url: entry.webpage_url || entry.url || sourceUrl,
    }));

  return {
    kind: 'playlist',
    id: data.id || 'playlist',
    url: data.webpage_url || sourceUrl,
    title: data.title || 'Untitled playlist',
    channel: data.uploader || data.channel || 'Unknown channel',
    itemCount: entries.length,
    thumbnail: pickHttpsThumbnail(data) || (entries[0] ? entries[0].thumbnail : null),
    entries,
  };
}

export function normalizeSingleMedia(data, sourceUrl) {
  const formats = Array.isArray(data.formats)
    ? data.formats.map((f) => ({
        formatId: f.format_id || '',
        ext: f.ext || '',
        vcodec: f.vcodec || 'none',
        acodec: f.acodec || 'none',
        height: Number.isFinite(f.height) ? f.height : 0,
        width: Number.isFinite(f.width) ? f.width : 0,
        fps: Number.isFinite(f.fps) ? f.fps : null,
        abr: Number.isFinite(f.abr) ? f.abr : null,
      }))
    : [];

  const manualSubs = summarizeSubtitles(data.subtitles, 'manual');
  const autoSubs = summarizeSubtitles(data.automatic_captions, 'auto');
  const heights = [...new Set(
    formats
      .filter((f) => f.vcodec !== 'none' && f.height > 0)
      .map((f) => f.height)
  )].sort((a, b) => b - a);

  return {
    kind: 'video',
    id: data.id || 'media',
    url: data.webpage_url || sourceUrl,
    title: data.title || 'Untitled media',
    channel: data.uploader || data.channel || 'Unknown channel',
    duration: Number.isFinite(data.duration) ? data.duration : null,
    thumbnail: pickHttpsThumbnail(data),
    heights,
    formats,
    subtitles: {
      manual: manualSubs,
      auto: autoSubs,
    },
  };
}

function summarizeSubtitles(subMap, source) {
  if (!subMap || typeof subMap !== 'object') {
    return [];
  }
  return Object.keys(subMap)
    .sort()
    .map((code) => ({
      code,
      source,
      label: source === 'auto' ? `${code} (Auto-generated)` : `${code} (Manual)`,
    }));
}

function pickHttpsThumbnail(data) {
  if (typeof data?.thumbnail === 'string' && data.thumbnail.startsWith('https://')) {
    return data.thumbnail;
  }
  if (Array.isArray(data?.thumbnails)) {
    for (let index = data.thumbnails.length - 1; index >= 0; index -= 1) {
      const candidate = data.thumbnails[index]?.url;
      if (typeof candidate === 'string' && candidate.startsWith('https://')) {
        return candidate;
      }
    }
  }
  return null;
}

function runInspectProcess(ytdlpPath, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ytdlpPath, args, { shell: false, windowsHide: true });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', (error) => {
      const wrapped = new Error(formatFriendlyError('MISSING_TOOLS'));
      wrapped.code = 'MISSING_TOOLS';
      wrapped.technical = error.stack || error.message;
      reject(wrapped);
    });
    child.on('close', (code) => {
      if (code === 0 && stdout.trim()) {
        resolve(stdout);
        return;
      }
      const errorCode = classifyYtDlpError(stderr);
      const wrapped = new Error(formatFriendlyError(errorCode));
      wrapped.code = errorCode;
      wrapped.technical = stderr || `yt-dlp exited with code ${code}`;
      reject(wrapped);
    });
  });
}
