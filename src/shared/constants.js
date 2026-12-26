// Shared constants, IPC channel names, and URL validation used by main, services, and renderer.
// Note: preload.cjs is sandboxed CommonJS and cannot import ES modules, so it repeats IPC_CHANNELS.
// tests/ipc-channels.test.js checks that both copies stay identical.

export const APP_NAME = 'OMEN';

export const DOWNLOAD_STATUS = Object.freeze({
  QUEUED: 'queued',
  DOWNLOADING: 'downloading',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
});

export const DOWNLOAD_TYPE = Object.freeze({
  VIDEO: 'video',
  AUDIO: 'audio',
  SUBTITLES: 'subtitles',
});

export const VIDEO_CONTAINERS = Object.freeze(['mp4', 'mkv', 'webm']);
export const VIDEO_CODECS = Object.freeze(['auto', 'h264', 'h265', 'av1', 'vp9']);
export const VIDEO_QUALITIES = Object.freeze(['best', '2160', '1440', '1080', '720', '480', '360']);

export const AUDIO_FORMATS = Object.freeze(['mp3', 'wav', 'flac', 'aac', 'm4a', 'opus']);
export const AUDIO_QUALITIES = Object.freeze(['best', '320', '256', '192', '128']);

export const SUBTITLE_FORMATS = Object.freeze(['srt', 'vtt', 'ass', 'lrc']);

export const IPC_CHANNELS = Object.freeze({
  APP_GET_INFO: 'app:get-info',
  APP_COPY_TEXT: 'app:copy-text',
  APP_GET_ERROR_LOG: 'app:get-error-log',

  DEPS_GET_STATUS: 'deps:get-status',
  DEPS_INSTALL_ALL: 'deps:install-all',
  DEPS_CANCEL: 'deps:cancel',
  DEPS_CHECK_UPDATES: 'deps:check-updates',
  DEPS_REPAIR: 'deps:repair',
  DEPS_PROGRESS: 'deps:progress',

  MEDIA_INSPECT: 'media:inspect',

  DOWNLOAD_START: 'download:start',
  DOWNLOAD_START_PLAYLIST: 'download:start-playlist',
  DOWNLOAD_LIST: 'download:list',
  DOWNLOAD_CANCEL: 'download:cancel',
  DOWNLOAD_RETRY: 'download:retry',
  DOWNLOAD_REMOVE: 'download:remove',
  DOWNLOAD_CLEAR_FINISHED: 'download:clear-finished',
  DOWNLOAD_OPEN_FILE: 'download:open-file',
  DOWNLOAD_OPEN_FOLDER: 'download:open-folder',
  DOWNLOAD_PICK_FOLDER: 'download:pick-folder',
  DOWNLOAD_UPDATED: 'download:updated',

  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
});

export const DEFAULT_SETTINGS = Object.freeze({
  downloadFolder: '',
  defaultQuality: 'best',
  defaultVideoFormat: 'mp4',
  defaultAudioFormat: 'mp3',
  defaultAudioQuality: '192',
  maxConcurrentDownloads: 2,
});

export const MIN_CONCURRENCY = 1;
export const MAX_CONCURRENCY = 5;

export function validateMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'Please enter a valid link starting with http:// or https://.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please paste a link before clicking Analyze.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'That link does not look valid. Check for typos and try again.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http:// and https:// links are allowed.' };
  }

  if (!parsed.hostname) {
    return { valid: false, error: 'The link is missing a website name.' };
  }

  return { valid: true, url: parsed.toString() };
}

export function formatFriendlyError(code, detail) {
  const messages = {
    INVALID_URL: 'That link does not look valid. Paste a full http:// or https:// link.',
    UNSUPPORTED_URL: 'This website is not supported by yt-dlp yet.',
    UNAVAILABLE: 'This media is unavailable, private, or removed.',
    NETWORK: 'Could not reach the site. Check your internet connection and try again.',
    MISSING_TOOLS: 'Required tools are missing. Open Settings to install or repair them.',
    FFMPEG_FAILED: 'FFmpeg could not process this file. Try another format or repair tools in Settings.',
    DISK_FULL: 'Not enough free disk space in the selected folder.',
    PERMISSION_DENIED: 'OMEN does not have permission to write to that folder. Choose another folder.',
    INVALID_FOLDER: 'The selected download folder does not exist or cannot be used.',
    CANCELLED: 'Download cancelled.',
    INTERRUPTED: 'OMEN closed before this download finished. Click Retry to resume.',
    PROCESS_EXITED: 'The download stopped unexpectedly. Try again or copy technical details.',
    DRM_PROTECTED: 'This content appears to be DRM-protected. OMEN cannot download DRM media.',
  };

  const base = messages[code] || 'Something went wrong while completing that action.';
  return detail ? `${base} ${detail}` : base;
}
