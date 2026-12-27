// Shared DOM and formatting helpers for renderer views. Uses textContent only (never innerHTML).

export function byId(id) {
  return document.getElementById(id);
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 'Duration unknown';
  }
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function shortenFolderName(folderPath) {
  if (!folderPath) return 'Downloads folder';
  const normalized = folderPath.replace(/\\/g, '/').replace(/\/+$/, '');
  const parts = normalized.split('/');
  const last = parts[parts.length - 1];
  return last || folderPath;
}

export function setActiveOptionButton(container, dataAttr, selectedValue) {
  const buttons = container.querySelectorAll('button');
  for (const button of buttons) {
    const isMatch = button.getAttribute(dataAttr) === selectedValue;
    button.classList.toggle('is-selected', isMatch);
    button.setAttribute('aria-pressed', String(isMatch));
  }
}

export function makeIcon(iconClass) {
  const span = document.createElement('span');
  span.className = `icon ${iconClass}`;
  span.setAttribute('aria-hidden', 'true');
  return span;
}

export function makeButton(label, className, onClick, iconClass) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  if (iconClass) {
    button.appendChild(makeIcon(iconClass));
  }
  const text = document.createElement('span');
  text.textContent = label;
  button.appendChild(text);
  button.addEventListener('click', onClick);
  return button;
}

export function statusLabelText(status) {
  const labels = {
    queued: 'Queued',
    downloading: 'Downloading',
    processing: 'Processing',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };
  return labels[status] || status;
}

export function formatBytesSimple(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[index]}`;
}

export function formatRowStatusLabel(item) {
  if (item.status === 'downloading') {
    return item.stepLabel || 'Downloading';
  }
  if (item.status === 'processing') {
    return item.stepLabel || 'Merging';
  }
  return statusLabelText(item.status);
}

export function formatProgressLabel(item) {
  if (item.status === 'processing') {
    return 'Processing...';
  }
  if (item.status === 'queued') {
    return 'Waiting';
  }
  if (Number.isFinite(item.percent)) {
    return `${Math.round(item.percent)}%`;
  }
  return 'Calculating...';
}

export function formatDownloadDetails(item) {
  if (item.status === 'downloading') {
    const speed = item.speedText || 'Calculating...';
    const downloaded = formatBytesSimple(item.downloadedBytes);
    const total = item.totalBytes > 0 ? formatBytesSimple(item.totalBytes) : null;

    let size = 'Calculating...';
    if (downloaded && total) {
      size = `${downloaded} / ${total}`;
    } else if (downloaded) {
      size = `${downloaded} / Calculating...`;
    }

    const eta = item.etaText ? `${item.etaText} left` : 'Calculating...';
    return `${speed} · ${size} · ${eta}`;
  }

  if (item.status === 'processing') {
    const step = item.stepLabel || 'Merging';
    return `${step}...`;
  }

  const parts = [item.formatLabel || item.type];
  const finalSize = formatBytesSimple(item.probe?.sizeBytes);
  if (item.status === 'completed' && finalSize) {
    parts.push(finalSize);
  }
  return parts.filter(Boolean).join(' · ');
}

export function warnIfFontsMissing() {
  if (!document.fonts || typeof document.fonts.ready?.then !== 'function') {
    return;
  }
  document.fonts.ready.then(() => {
    const loaded = [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replace(/['"]/g, ''));

    for (const expected of ['Libre Baskerville', 'Inter']) {
      if (!loaded.includes(expected)) {
        console.warn(`Font "${expected}" did not load; falling back to system font.`);
      }
    }
  });
}
