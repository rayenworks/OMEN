// Persists download history in JSON and marks interrupted active jobs as failed after restart.

import path from 'node:path';
import { DOWNLOAD_STATUS, formatFriendlyError } from '../../shared/constants.js';
import { readJsonFile, writeJsonFileAtomic } from './json-file.js';

const ACTIVE_STATES = new Set([
  DOWNLOAD_STATUS.QUEUED,
  DOWNLOAD_STATUS.DOWNLOADING,
  DOWNLOAD_STATUS.PROCESSING,
]);

export function markInterruptedItems(items) {
  return items.map((item) => {
    if (!ACTIVE_STATES.has(item.status)) {
      return item;
    }

    return {
      ...item,
      status: DOWNLOAD_STATUS.FAILED,
      speedText: '',
      etaText: '',
      error: formatFriendlyError('INTERRUPTED'),
      updatedAt: new Date().toISOString(),
    };
  });
}

export function createHistoryStore(userDataDir) {
  const filePath = path.join(userDataDir, 'history.json');

  async function load() {
    const data = await readJsonFile(filePath, []);
    if (!Array.isArray(data)) {
      return [];
    }
    const cleaned = markInterruptedItems(data);
    await writeJsonFileAtomic(filePath, cleaned);
    return cleaned;
  }

  async function save(items) {
    const safeList = Array.isArray(items) ? items : [];
    await writeJsonFileAtomic(filePath, safeList);
  }

  return { filePath, load, save };
}
