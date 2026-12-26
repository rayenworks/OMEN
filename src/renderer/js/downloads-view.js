// Renders and updates the Downloads list efficiently (updates only changed rows when possible).

import { byId, makeButton, makeIcon, statusLabelText } from './ui-helpers.js';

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

  function buildRow(item) {
    const li = document.createElement('li');
    li.className = 'download-row';
    li.dataset.id = item.id;
    populateRow(li, item);
    return li;
  }

  function populateRow(li, item) {
    li.textContent = '';

    const top = document.createElement('div');
    top.className = 'download-row-top';

    const info = document.createElement('div');
    info.className = 'download-row-info';

    const title = document.createElement('div');
    title.className = 'download-row-title';
    title.textContent = item.title || item.url;

    const meta = document.createElement('div');
    meta.className = 'download-row-meta';
    const metaParts = [item.formatLabel || item.type];
    if (item.speedText) metaParts.push(item.speedText);
    if (item.etaText) metaParts.push(`ETA ${item.etaText}`);
    meta.textContent = metaParts.join(' · ');

    info.append(title, meta);

    const status = document.createElement('div');
    status.className = 'download-row-status';
    if (item.status === 'failed' || item.status === 'cancelled') {
      status.classList.add('is-error');
      status.appendChild(makeIcon('icon-alert'));
    } else if (item.status === 'completed') {
      status.classList.add('is-completed');
      status.appendChild(makeIcon('icon-check'));
    }
    const label = document.createElement('span');
    const percentText = item.status === 'downloading' && Number.isFinite(item.percent)
      ? ` ${item.percent}%`
      : '';
    label.textContent = `${statusLabelText(item.status)}${percentText}`;
    status.appendChild(label);

    top.append(info, status);
    li.appendChild(top);

    if (item.status === 'downloading' || item.status === 'processing' || item.status === 'queued') {
      const progress = document.createElement('progress');
      progress.className = 'progress-bar';
      progress.max = 100;
      const pct = item.status === 'processing' ? 100 : Math.min(100, Math.max(0, Number(item.percent) || 0));
      progress.value = pct;
      progress.setAttribute('aria-label', `${item.title || 'Download'} progress`);
      li.appendChild(progress);
    }

    if (item.error && (item.status === 'failed' || item.status === 'cancelled')) {
      const errorRow = document.createElement('div');
      errorRow.className = 'download-row-error';
      errorRow.appendChild(makeIcon('icon-alert'));
      const errorText = document.createElement('span');
      errorText.textContent = item.error;
      errorRow.appendChild(errorText);
      li.appendChild(errorRow);
    }

    const actions = document.createElement('div');
    actions.className = 'download-row-actions';

    if (item.status === 'queued' || item.status === 'downloading' || item.status === 'processing') {
      actions.appendChild(
        makeButton('Cancel', 'btn btn-danger-outline btn-compact', async () => {
          const result = await window.omen.cancelDownload(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-x')
      );
    }

    if (item.status === 'completed') {
      actions.appendChild(
        makeButton('Open file', 'btn btn-compact', async () => {
          const result = await window.omen.openDownloadFile(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-open')
      );
      actions.appendChild(
        makeButton('Open folder', 'btn btn-compact', async () => {
          const result = await window.omen.openDownloadFolder(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-folder')
      );
    }

    if (item.status === 'failed' || item.status === 'cancelled') {
      actions.appendChild(
        makeButton('Retry', 'btn btn-compact', async () => {
          const result = await window.omen.retryDownload(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-retry')
      );
      actions.appendChild(
        makeButton('Open folder', 'btn btn-compact', async () => {
          const result = await window.omen.openDownloadFolder(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-folder')
      );
    }

    if (item.status !== 'downloading' && item.status !== 'processing') {
      actions.appendChild(
        makeButton('Remove', 'btn btn-compact', async () => {
          const result = await window.omen.removeDownload(item.id);
          if (!result.ok) showError(result.error);
        }, 'icon-trash')
      );
    }

    li.appendChild(actions);
  }

  function renderAll(items) {
    const activeCount = items.filter(
      (item) => item.status === 'queued' || item.status === 'downloading' || item.status === 'processing'
    ).length;
    onActiveCountChange(activeCount);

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
      const row = buildRow(item);
      rowCache.set(item.id, row);
      listEl.appendChild(row);
    }
  }

  function update(payload) {
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const changed = payload?.item;

    const activeCount = items.filter(
      (item) => item.status === 'queued' || item.status === 'downloading' || item.status === 'processing'
    ).length;
    onActiveCountChange(activeCount);

    if (changed && rowCache.has(changed.id) && rowCache.size === items.length) {
      populateRow(rowCache.get(changed.id), changed);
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
