// Safely parses line-based yt-dlp progress output, partial chunks, and final file path markers.
// Free of Electron imports so it can be tested directly with node:test.

export const PROGRESS_PREFIX = 'OMEN_PROGRESS|';
export const FILEPATH_PREFIX = 'OMEN_FILE|';

export function createLineBuffer(onLine) {
  let remainder = '';

  function push(chunk) {
    remainder += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    const lines = remainder.split(/\r?\n|\r/);
    remainder = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) {
        onLine(trimmed);
      }
    }
  }

  function flush() {
    const trimmed = remainder.trim();
    remainder = '';
    if (trimmed) {
      onLine(trimmed);
    }
  }

  return { push, flush };
}

export function parseProgressLine(line) {
  if (typeof line !== 'string' || !line.trim()) {
    return null;
  }

  if (line.startsWith(FILEPATH_PREFIX)) {
    const filePath = line.slice(FILEPATH_PREFIX.length).trim();
    return filePath ? { kind: 'filepath', filePath } : null;
  }

  if (line.startsWith(PROGRESS_PREFIX)) {
    const payload = line.slice(PROGRESS_PREFIX.length);
    const parts = payload.split('|');
    const status = (parts[0] || '').trim();
    const downloadedBytes = toSafeNumber(parts[1]);
    const totalBytes = toSafeNumber(parts[2]) || toSafeNumber(parts[3]);
    const speedBytes = toSafeNumber(parts[4]);
    const etaSeconds = toSafeNumber(parts[5]);
    const percent = computePercent(downloadedBytes, totalBytes, parts[6]);
    const vcodec = normalizeCodecField(parts[7]);
    const acodec = normalizeCodecField(parts[8]);
    const stepLabel = detectStreamStep(vcodec, acodec);

    return {
      kind: 'progress',
      status: status === 'finished' ? 'finished' : 'downloading',
      stepLabel,
      percent,
      downloadedBytes,
      totalBytes,
      speedBytes,
      speedText: speedBytes !== null && speedBytes > 0 ? `${formatBytes(speedBytes)}/s` : '',
      etaSeconds,
      etaText: etaSeconds !== null && etaSeconds >= 0 && Number.isFinite(etaSeconds) ? formatEta(etaSeconds) : '',
    };
  }

  const stageInfo = detectPostProcessStage(line);
  if (stageInfo) {
    return { kind: 'stage', status: 'processing', stepLabel: stageInfo, label: line };
  }

  return null;
}

function normalizeCodecField(raw) {
  if (!raw) return '';
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === 'na' || cleaned === 'unknown') return '';
  return cleaned;
}

export function detectStreamStep(vcodec, acodec) {
  const hasVideo = Boolean(vcodec && vcodec !== 'none');
  const hasAudio = Boolean(acodec && acodec !== 'none');
  if (hasVideo && !hasAudio) return 'Video';
  if (hasAudio && !hasVideo) return 'Audio';
  if (hasVideo && hasAudio) return 'Video';
  return '';
}

export function detectPostProcessStage(line) {
  if (line.startsWith('[Merger]')) return 'Merging';
  if (line.startsWith('[ExtractAudio]')) return 'Converting';
  if (line.startsWith('[VideoConvertor]') || line.startsWith('[VideoRemuxer]')) return 'Converting';
  if (line.startsWith('[EmbedSubtitle]')) return 'Embedding subtitles';
  return '';
}

function toSafeNumber(raw) {
  if (!raw || raw === 'NA' || raw === 'None') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function computePercent(downloaded, total, fallbackPercentRaw) {
  if (downloaded !== null && total !== null && total > 0) {
    return Math.min(100, Math.max(0, Math.round((downloaded / total) * 1000) / 10));
  }
  const fallback = String(fallbackPercentRaw || '').replace('%', '').trim();
  if (!fallback || fallback === 'NA' || fallback === 'None') {
    return null;
  }
  const numeric = Number(fallback);
  if (Number.isFinite(numeric)) {
    return Math.min(100, Math.max(0, Math.round(numeric * 10) / 10));
  }
  return null;
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[index]}`;
}

export function formatEta(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function classifyYtDlpError(stderrText) {
  const text = String(stderrText || '').toLowerCase();

  if (text.includes('drm') || text.includes('widevine') || text.includes('protected')) {
    return 'DRM_PROTECTED';
  }
  if (text.includes('unsupported url')) {
    return 'UNSUPPORTED_URL';
  }
  if (
    text.includes('video unavailable') ||
    text.includes('private video') ||
    text.includes('has been removed') ||
    text.includes('account associated with this video has been terminated')
  ) {
    return 'UNAVAILABLE';
  }
  if (text.includes('no space left') || text.includes('enospc')) {
    return 'DISK_FULL';
  }
  if (text.includes('permission denied') || text.includes('eacces') || text.includes('eperm')) {
    return 'PERMISSION_DENIED';
  }
  if (
    text.includes('unable to download') ||
    text.includes('getaddrinfo') ||
    text.includes('timed out') ||
    text.includes('network is unreachable') ||
    text.includes('connection reset')
  ) {
    return 'NETWORK';
  }
  if (text.includes('ffmpeg') || text.includes('postprocessing')) {
    return 'FFMPEG_FAILED';
  }

  return 'PROCESS_EXITED';
}
