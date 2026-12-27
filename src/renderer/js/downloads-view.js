// Renders the Downloads list and updates only the single changed row without rebuilding the list.

import {
  byId,
  formatDownloadDetails,
  formatProgressLabel,
  formatRowStatusLabel,
  makeButton,
  makeIcon,
} from './ui-helpers.js';

export function createDownloadsView({ onActiveCountChange }) {
  const listEl = byId('downloads-list');
  const emptyEl = byId('downloads-empty');
  const noticeEl = byId('downloads-notice');
  const noticeTextEl = byId('downloads-notice-text');
  const clearBtn = byId('clear-finished-btn');
  const rowCache = new Map();

  function showError(message) {
    noticeEl.hidden = false;
    noticeTextEl.textContent = message;
  }

  function clearError() {
    noticeEl.hidden = true;
    noticeTextEl.textContent = '';
  }

  function createRowElements(item) {
    const li = document.createElement('li');
    li.className = 'download-row';
    li.dataset.id = item.id;

    const top = document.createElement('div');
    top.className = 'download-row-top';

    const title = document.createElement('div');
    title.className = 'download-row-title';

    const status = document.createElement('div');
    status.className = 'download-row-status';

    top.append(title, status);

    const progressRow = document.createElement('div');
    progressRow.className = 'download-progress-row';

    const bar = document.createElement('progress');
    bar.className = 'download-progress-bar';
    bar.max = 100;

    const processingTrack = document.createElement('div');
    processingTrack.className = 'download-processing-track';
    const processingFill = document.createElement('div');
    processingFill.className = 'download-processing-fill';
    processingTrack.appendChild(processingFill);

    const percentText = document.createElement('span');
    percentText.className = 'download-progress-percent';

    progressRow.append(bar, processingTrack, percentText);

    const details = document.createElement('div');
    details.className = 'download-row-details';

    const errorRow = document.createElement('div');
    errorRow.className = 'download-row-error';
    errorRow.appendChild(makeIcon('icon-alert'));
    const errorText = document.createElement('span');
    errorRow.appendChild(errorText);

    const actions = document.createElement('div');
    actions.className = 'download-row-actions';

    li.append(top, progressRow, details, errorRow, actions);

    const refs = {
      li,
      title,
      status,
      progressRow,
      bar,
      processingTrack,
      percentText,
      details,
      errorRow,
      errorText,
      actions,
      lastStatus: null,
    };

    patchRow(refs, item);
    return refs;
  }

  function patchRow(refs, item) {
    refs.title.textContent = item.title || item.url;
    refs.bar.setAttribute('aria-label', `${item.title || 'Download'} progress`);

    const statusChanged = refs.lastStatus !== item.status;
    updateStatusBadge(refs.status, item);
    updateProgressSection(refs, item);

    refs.details.textContent = formatDownloadDetails(item);

    const showErrorLine = Boolean(
      item.error && (item.status === 'failed' || item.status === 'cancelled')
    );
    refs.errorRow.hidden = !showErrorLine;
    refs.errorText.textContent = showErrorLine ? item.error : '';

    if (statusChanged) {
      rebuildActionButtons(refs.actions, item);
      refs.lastStatus = item.status;
    }
  }

  function updateStatusBadge(statusEl, item) {
    statusEl.className = 'download-row-status';
    statusEl.textContent = '';

    if (item.status === 'failed' || item.status === 'cancelled') {
      statusEl.classList.add('is-error');
      statusEl.appendChild(makeIcon('icon-alert'));
    } else if (item.status === 'completed') {
      statusEl.classList.add('is-completed');
      statusEl.appendChild(makeIcon('icon-check'));
    }

    const label = document.createElement('span');
    label.textContent = formatRowStatusLabel(item);
    statusEl.appendChild(label);
  }

  function updateProgressSection(refs, item) {
    const isActive =
      item.status === 'queued' ||
      item.status === 'downloading' ||
      item.status === 'processing';

    refs.progressRow.hidden = !isActive;
    if (!isActive) return;

    const isProcessing = item.status === 'processing';
    refs.bar.hidden = isProcessing;
    refs.processingTrack.hidden = !isProcessing;

    if (!isProcessing) {
      if (Number.isFinite(item.percent)) {
        refs.bar.value = Math.min(100, Math.max(0, item.percent));
      } else {
        refs.bar.value = 0;
      }
    }

    refs.percentText.textContent = formatProgressLabel(item);
  }

  function rebuildActionButtons(actionsEl, item) {
    actionsEl.textContent = '';

    if (
      item.status === 'queued' ||
      item.status === 'downloading' ||
      item.status === 'processing'
    ) {
      actionsEl.appendChild(
        makeButton('Cancel', 'btn btn-danger-outline btn-compact', async () => {
          const result = await window.omen.cancelDownload(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-x')
      );
    }

    if (item.status === 'completed') {
      actionsEl.appendChild(
        makeButton('Open file', 'btn btn-compact', async () => {
          const result = await window.omen.openDownloadFile(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-open')
      );
      actionsEl.appendChild(
        makeButton('Open folder', 'btn btn-compact', async () => {
          const result = await window.omen.openDownloadFolder(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-folder')
      );
    }

    if (item.status === 'failed' || item.status === 'cancelled') {
      actionsEl.appendChild(
        makeButton('Retry', 'btn btn-compact', async () => {
          const result = await window.omen.retryDownload(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-retry')
      );
      actionsEl.appendChild(
        makeButton('Open folder', 'btn btn-compact', async () => {
          const result = await window.omen.openDownloadFolder(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-folder')
      );
    }

    if (item.status !== 'downloading' && item.status !== 'processing') {
      actionsEl.appendChild(
        makeButton('Remove', 'btn btn-compact', async () => {
          const result = await window.omen.removeDownload(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-trash')
      );
    }
  }

  function updateBadge(items) {
    const activeCount = items.filter(
      (item) =>
        item.status === 'queued' ||
        item.status === 'downloading' ||
        item.status === 'processing'
    ).length;
    onActiveCountChange(activeCount);
  }

  function renderAll(items) {
    updateBadge(items);

    if (items.length === 0) {
      emptyEl.hidden = false;
      listEl.hidden = true;
      listEl.textContent = '';
      rowCache.clear();
      return;
    }

    emptyEl.hidden = true;
    listEl.hidden = false;
    listEl.textContent = '';
    rowCache.clear();

    for (const item of items) {
      const refs = createRowElements(item);
      rowCache.set(item.id, refs);
      listEl.appendChild(refs.li);
    }
  }

  function update(payload) {
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const changed = payload?.item;
    updateBadge(items);

    // Fast path: update only the single changed row without touching the rest of the list.
    if (changed && rowCache.has(changed.id) && rowCache.size === items.length) {
      patchRow(rowCache.get(changed.id), changed);
      return;
    }

    // Add one newly enqueued item at the top without rebuilding existing rows.
    if (changed && !rowCache.has(changed.id) && rowCache.size + 1 === items.length && items[0]?.id === changed.id) {
      emptyEl.hidden = true;
      listEl.hidden = false;
      const refs = createRowElements(changed);
      rowCache.set(changed.id, refs);
      listEl.prepend(refs.li);
      return;
    }

    renderAll(items);
  }

  function init() {
    clearBtn.addEventListener('click', async () => {
      clearError();
      const result = await window.omen.clearFinishedDownloads();
      if (!result.ok) {
        showError(result.error);
        return;
      }
      renderAll(result.data);
    });
  }

  return { init, renderAll, update };
}
