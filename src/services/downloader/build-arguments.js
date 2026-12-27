// Converts validated user choices into a safe yt-dlp argument array (never a shell string).
// Free of Electron imports so it can be tested directly with node:test.

import path from 'node:path';
import {
  AUDIO_FORMATS,
  AUDIO_QUALITIES,
  DOWNLOAD_TYPE,
  SUBTITLE_FORMATS,
  VIDEO_CODECS,
  VIDEO_CONTAINERS,
  VIDEO_QUALITIES,
  validateMediaUrl,
} from '../../shared/constants.js';
import { FILEPATH_PREFIX, PROGRESS_PREFIX } from './parse-progress.js';

const CODEC_PATTERNS = {
  h264: 'avc1',
  h265: 'hev1|hvc1',
  av1: 'av01',
  vp9: 'vp09|vp9',
};

const AUDIO_COMPATIBILITY = {
  mp4: '[ext=m4a]',
  mkv: '',
  webm: '[ext=webm]',
};

const PROGRESS_TEMPLATE = [
  `${PROGRESS_PREFIX}%(progress.status)s`,
  '%(progress.downloaded_bytes)s',
  '%(progress.total_bytes)s',
  '%(progress.total_bytes_estimate)s',
  '%(progress.speed)s',
  '%(progress.eta)s',
  '%(progress._percent_str)s',
  '%(info.vcodec)s',
  '%(info.acodec)s',
].join('|');

export function buildBaseToolArgs(toolPaths = {}) {
  const args = ['--ignore-config', '--no-warnings'];
  if (toolPaths.ffmpegDir) {
    args.push('--ffmpeg-location', toolPaths.ffmpegDir);
  }
  if (toolPaths.denoPath) {
    args.push('--js-runtimes', `deno:${toolPaths.denoPath}`);
  }
  return args;
}

export function buildDownloadArguments(options, toolPaths = {}) {
  const urlCheck = validateMediaUrl(options?.url);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.error);
  }

  const downloadType = options.type || DOWNLOAD_TYPE.VIDEO;
  const outputFolder = options.outputFolder;
  if (!outputFolder || typeof outputFolder !== 'string') {
    throw new Error('A valid download folder is required.');
  }

  const args = [
    ...buildBaseToolArgs(toolPaths),
    '--newline',
    '--progress',
    '--no-quiet',
    '--no-playlist',
    '--no-overwrites',
    '--continue',
    '--progress-template',
    PROGRESS_TEMPLATE,
    '--print',
    `after_move:${FILEPATH_PREFIX}%(filepath)s`,
    '-P',
    outputFolder,
    '-o',
    '%(title).180B [%(id)s]%(height& {}p|)s.%(ext)s',
  ];

  if (downloadType === DOWNLOAD_TYPE.AUDIO) {
    appendAudioArgs(args, options);
  } else if (downloadType === DOWNLOAD_TYPE.SUBTITLES) {
    appendSubtitleOnlyArgs(args, options);
  } else {
    appendVideoArgs(args, options);
    if (options.includeSubtitles) {
      appendSubtitleEmbedArgs(args, options);
    }
  }

  // "--" ensures a URL starting with "-" is never parsed as a yt-dlp option.
  args.push('--', urlCheck.url);
  return args;
}

function appendVideoArgs(args, options) {
  const quality = VIDEO_QUALITIES.includes(String(options.quality))
    ? String(options.quality)
    : 'best';
  const container = VIDEO_CONTAINERS.includes(options.format) ? options.format : 'mp4';
  const codec = VIDEO_CODECS.includes(options.codec) ? options.codec : 'auto';

  const heightFilter = quality === 'best' ? '' : `[height<=${quality}]`;
  const codecFilter = codec !== 'auto' ? `[vcodec~='^(${CODEC_PATTERNS[codec]})']` : '';
  const audioFilter = AUDIO_COMPATIBILITY[container] || '';

  const formatParts = [];
  if (codecFilter) {
    formatParts.push(`bv*${heightFilter}${codecFilter}+ba${audioFilter}`);
    if (options.allowReencode) {
      formatParts.push(`bv*${heightFilter}+ba`);
    }
  } else {
    formatParts.push(`bv*${heightFilter}+ba${audioFilter}`);
    formatParts.push(`bv*${heightFilter}+ba`);
  }
  formatParts.push(`b${heightFilter}`);

  args.push('-f', formatParts.join('/'));
  args.push('--merge-output-format', container);
}

function appendAudioArgs(args, options) {
  const format = AUDIO_FORMATS.includes(options.audioFormat) ? options.audioFormat : 'mp3';
  const quality = AUDIO_QUALITIES.includes(String(options.audioQuality))
    ? String(options.audioQuality)
    : '192';

  args.push('-f', 'ba/b');
  args.push('-x', '--audio-format', format);

  if (format === 'mp3' || format === 'aac' || format === 'm4a' || format === 'opus') {
    const qualityArg = quality === 'best' ? '0' : `${quality}K`;
    args.push('--audio-quality', qualityArg);
  }
}

function appendSubtitleOnlyArgs(args, options) {
  const subFormat = SUBTITLE_FORMATS.includes(options.subtitleFormat) ? options.subtitleFormat : 'srt';
  const subLang = sanitizeSubLang(options.subtitleLang);

  args.push('--skip-download');
  if (options.subtitleSource === 'auto') {
    args.push('--write-auto-subs');
  } else if (options.subtitleSource === 'both') {
    args.push('--write-subs', '--write-auto-subs');
  } else {
    args.push('--write-subs');
  }
  args.push('--sub-langs', subLang);
  args.push('--sub-format', subFormat);
  args.push('--convert-subs', subFormat);
}

function appendSubtitleEmbedArgs(args, options) {
  const container = VIDEO_CONTAINERS.includes(options.format) ? options.format : 'mp4';
  if (container === 'webm') {
    return; // WebM cannot reliably embed SRT/ASS subtitles without re-muxing issues.
  }

  const subLang = sanitizeSubLang(options.subtitleLang);
  if (options.subtitleSource === 'auto') {
    args.push('--write-auto-subs');
  } else {
    args.push('--write-subs');
  }
  args.push('--sub-langs', subLang);
  args.push('--embed-subs');
}

export function sanitizeSubLang(lang) {
  if (typeof lang !== 'string' || !lang.trim()) {
    return 'en.*';
  }
  const cleaned = lang.trim().replace(/[^a-zA-Z0-9_,.*-]/g, '');
  return cleaned || 'en.*';
}

export function getCompatibilityInfo(availableFormats = [], container = 'mp4', codec = 'auto') {
  const videoFormats = availableFormats.filter((item) => item.vcodec && item.vcodec !== 'none');
  const maxHeight = videoFormats.reduce((max, item) => Math.max(max, item.height || 0), 0);

  const hasCodec = (name) => {
    if (name === 'auto') return true;
    const regex = new RegExp(`^(${CODEC_PATTERNS[name]})`, 'i');
    return videoFormats.some((item) => regex.test(item.vcodec));
  };

  const containerNote =
    container === 'mp4' && codec === 'vp9'
      ? 'VP9 inside MP4 has limited player support. MKV or WebM is recommended.'
      : container === 'webm' && (codec === 'h264' || codec === 'h265')
        ? 'WebM does not support H.264 or H.265 without re-encoding. Use MP4 or MKV.'
        : null;

  return {
    maxHeight,
    availableCodecs: VIDEO_CODECS.filter(hasCodec),
    subtitleEmbedSupported: container !== 'webm',
    warning: containerNote,
    needsReencode: codec !== 'auto' && !hasCodec(codec),
  };
}

export function getToolDirFromBinary(ffmpegBinaryPath) {
  return ffmpegBinaryPath ? path.dirname(ffmpegBinaryPath) : '';
}
