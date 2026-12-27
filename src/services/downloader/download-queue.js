// Manages the download queue, concurrency limit (1 to 5), retry, cancellation, and history updates.
// Free of Electron imports so it can be tested directly with node:test.

import { DOWNLOAD_STATUS, MAX_CONCURRENCY, MIN_CONCURRENCY } from '../../shared/constants.js';

export function createDownloadQueue({
  initialItems = [],
  maxConcurrent = 2,
  startTask,
  cancelTask,
  onChange = () => {},
}) {
  const items = initialItems.map((item) => ({ ...item }));
  let concurrency = clampConcurrency(maxConcurrent);
  const runningIds = new Set();

  function getItems() {
    return items.map((item) => ({ ...item }));
  }

  function getItemById(id) {
    const found = items.find((item) => item.id === id);
    return found ? { ...found } : null;
  }

  function getActiveCount() {
    return runningIds.size;
  }

  function setMaxConcurrent(value) {
    concurrency = clampConcurrency(value);
    pump();
    return concurrency;
  }

  function enqueue(item) {
    const entry = {
      ...item,
      status: DOWNLOAD_STATUS.QUEUED,
      percent: 0,
      speedText: '',
      etaText: '',
      error: null,
      filePath: null,
      createdAt: item.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    items.unshift(entry);
    emit(entry);
    pump();
    return { ...entry };
  }

  function updateItem(id, patch) {
    const target = items.find((item) => item.id === id);
    if (!target) return null;

    Object.assign(target, patch, { updatedAt: new Date().toISOString() });
    emit(target);
    return { ...target };
  }

  function cancel(id) {
    const target = items.find((item) => item.id === id);
    if (!target) return null;

    if (target.status === DOWNLOAD_STATUS.QUEUED) {
      target.status = DOWNLOAD_STATUS.CANCELLED;
      target.speedText = '';
      target.etaText = '';
      target.error = 'Download cancelled.';
      target.updatedAt = new Date().toISOString();
      emit(target);
      return { ...target };
    }

    if (runningIds.has(id)) {
      target.status = DOWNLOAD_STATUS.CANCELLED;
      target.speedText = '';
      target.etaText = '';
      target.error = 'Download cancelled.';
      target.updatedAt = new Date().toISOString();
      emit(target);
      if (cancelTask) {
        cancelTask(id);
      }
      return { ...target };
    }

    return { ...target };
  }

  function retry(id) {
    const target = items.find((item) => item.id === id);
    if (!target) return null;
        if (runningIds.has(id)) return { ...target };
    if (
      target.status !== DOWNLOAD_STATUS.FAILED &&
      target.status !== DOWNLOAD_STATUS.CANCELLED
    ) {
      return { ...target };
    }

    target.status = DOWNLOAD_STATUS.QUEUED;
    target.error = null;
    target.speedText = '';
    target.etaText = '';
    target.updatedAt = new Date().toISOString();
    emit(target);
    pump();
    return { ...target };
  }

  function remove(id) {
    if (runningIds.has(id)) {
      return false;
    }
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return false;
    items.splice(index, 1);
    onChange(null, getItems());
    return true;
  }

  function clearFinished() {
    for (let index = items.length - 1; index >= 0; index -= 1) {
      const status = items[index].status;
      if (
        status === DOWNLOAD_STATUS.COMPLETED ||
        status === DOWNLOAD_STATUS.FAILED ||
        status === DOWNLOAD_STATUS.CANCELLED
      ) {
        items.splice(index, 1);
      }
    }
    onChange(null, getItems());
  }

  function pump() {
    while (runningIds.size < concurrency) {
      const next = findOldestQueued(items);
      if (!next) break;
      runNext(next);
    }
  }

  function runNext(target) {
    runningIds.add(target.id);
    target.status = DOWNLOAD_STATUS.DOWNLOADING;
    target.updatedAt = new Date().toISOString();
    emit(target);

    Promise.resolve()
      .then(() =>
        startTask({ ...target }, (progressPatch) => {
          if (target.status === DOWNLOAD_STATUS.CANCELLED) return;
          updateItem(target.id, progressPatch);
        })
      )
      .then((result) => {
        if (target.status === DOWNLOAD_STATUS.CANCELLED) return;
        updateItem(target.id, {
          status: DOWNLOAD_STATUS.COMPLETED,
          percent: 100,
          speedText: '',
          etaText: '',
          filePath: result?.filePath || target.filePath || null,
          probe: result?.probe || null,
          error: null,
        });
      })
      .catch((error) => {
        if (target.status === DOWNLOAD_STATUS.CANCELLED) return;
        updateItem(target.id, {
          status: DOWNLOAD_STATUS.FAILED,
          speedText: '',
          etaText: '',
          error: error?.message || 'Download failed.',
          technicalError: error?.technical || null,
        });
      })
      .finally(() => {
        runningIds.delete(target.id);
        pump();
      });
  }

  function emit(changedItem) {
    onChange(changedItem ? { ...changedItem } : null, getItems());
  }

  return {
    getItems,
    getItemById,
    getActiveCount,
    setMaxConcurrent,
    enqueue,
    updateItem,
    cancel,
    retry,
    remove,
    clearFinished,
  };
}

function findOldestQueued(items) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index].status === DOWNLOAD_STATUS.QUEUED) {
      return items[index];
    }
  }
  return null;
}

function clampConcurrency(value) {
  const numeric = Number(value);
  if (!Number.isInteger(numeric)) return 2;
  return Math.min(MAX_CONCURRENCY, Math.max(MIN_CONCURRENCY, numeric));
}
