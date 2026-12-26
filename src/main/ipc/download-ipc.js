// Thin IPC handlers for starting, tracking, cancelling, retrying, and opening downloads.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dialog, shell } from 'electron';
import {
  AUDIO_FORMATS,
  AUDIO_QUALITIES,
  DOWNLOAD_TYPE,
  IPC_CHANNELS,
  SUBTITLE_FORMATS,
  VIDEO_CODECS,
  VIDEO_CONTAINERS,
  VIDEO_QUALITIES,
  formatFriendlyError,
  validateMediaUrl,
} from '../../shared/constants.js';
import { assertTrustedSender, fail, ok } from '../security.js';

export function registerDownloadIpc(ipcMain, {
  rendererHtmlPath,
  getMainWindow,
  queue,
  settingsStore,
  dependencyManager,
  logError,
}) {
  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_LIST, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      return ok(queue.getItems());
    } catch (error) {
      await logError('download:list', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_START, async (event, request) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const status = await dependencyManager.getStatus();
      if (!status.allInstalled) {
        return fail(formatFriendlyError('MISSING_TOOLS'));
      }

      const validated = await validateDownloadRequest(request, settingsStore.get().downloadFolder);
      const job = queue.enqueue({
        id: crypto.randomUUID(),
        title: cleanText(request?.title, 'Untitled media'),
        channel: cleanText(request?.channel, ''),
        thumbnail: pickSafeHttps(request?.thumbnail),
        url: validated.url,
        type: validated.type,
        formatLabel: describeFormat(validated),
        outputFolder: validated.outputFolder,
        options: validated,
      });
      return ok(job);
    } catch (error) {
      await logError('download:start', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_START_PLAYLIST, async (event, request) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const status = await dependencyManager.getStatus();
      if (!status.allInstalled) {
        return fail(formatFriendlyError('MISSING_TOOLS'));
      }

      const entries = Array.isArray(request?.entries) ? request.entries : [];
      if (entries.length === 0) {
        return fail('Select at least one playlist item to download.');
      }

      const fallbackFolder = settingsStore.get().downloadFolder;
      const created = [];
      for (const entry of entries) {
        const validated = await validateDownloadRequest(
          { ...request.options, url: entry.url },
          fallbackFolder
        );
        const job = queue.enqueue({
          id: crypto.randomUUID(),
          title: cleanText(entry.title, 'Playlist item'),
          channel: cleanText(entry.channel, ''),
          thumbnail: pickSafeHttps(entry.thumbnail),
          url: validated.url,
          type: validated.type,
          formatLabel: describeFormat(validated),
          outputFolder: validated.outputFolder,
          options: validated,
        });
        created.push(job);
      }
      return ok(created);
    } catch (error) {
      await logError('download:start-playlist', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_CANCEL, async (event, id) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      if (typeof id !== 'string' || !id) return fail('Invalid download ID.');
      return ok(queue.cancel(id));
    } catch (error) {
      await logError('download:cancel', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_RETRY, async (event, id) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      if (typeof id !== 'string' || !id) return fail('Invalid download ID.');
      return ok(queue.retry(id));
    } catch (error) {
      await logError('download:retry', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_REMOVE, async (event, id) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      if (typeof id !== 'string' || !id) return fail('Invalid download ID.');
      return ok(queue.remove(id));
    } catch (error) {
      await logError('download:remove', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_CLEAR_FINISHED, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      queue.clearFinished();
      return ok(queue.getItems());
    } catch (error) {
      await logError('download:clear-finished', error);
      return fail(error.message);
    }
  });

  // Open file and open folder accept only a download ID, never an arbitrary path from the renderer.
  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_OPEN_FILE, async (event, id) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const item = queue.getItemById(id);
      if (!item || !item.filePath) {
        return fail('That file is not available on disk.');
      }
      const openError = await shell.openPath(item.filePath);
      if (openError) return fail('Could not open the downloaded file.');
      return ok(true);
    } catch (error) {
      await logError('download:open-file', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_OPEN_FOLDER, async (event, id) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const item = queue.getItemById(id);
      if (!item) return fail('Download entry not found.');
      if (item.filePath) {
        shell.showItemInFolder(item.filePath);
        return ok(true);
      }
      if (item.outputFolder) {
        await shell.openPath(item.outputFolder);
        return ok(true);
      }
      return fail('Folder path is not available.');
    } catch (error) {
      await logError('download:open-folder', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_PICK_FOLDER, async (event, initialPath) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const result = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Choose download folder',
        defaultPath: typeof initialPath === 'string' && initialPath ? initialPath : settingsStore.get().downloadFolder,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return ok(null);
      }
      return ok(result.filePaths[0]);
    } catch (error) {
      await logError('download:pick-folder', error);
      return fail('Could not open the folder picker.');
    }
  });
}

async function validateDownloadRequest(request, fallbackFolder) {
  const urlCheck = validateMediaUrl(request?.url);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.error);
  }

  const outputFolder = typeof request?.outputFolder === 'string' && request.outputFolder.trim()
    ? path.resolve(request.outputFolder.trim())
    : path.resolve(fallbackFolder);

  try {
    await fs.mkdir(outputFolder, { recursive: true });
    await fs.access(outputFolder);
  } catch {
    throw new Error(formatFriendlyError('INVALID_FOLDER'));
  }

  const type = Object.values(DOWNLOAD_TYPE).includes(request?.type)
    ? request.type
    : DOWNLOAD_TYPE.VIDEO;

  return {
    url: urlCheck.url,
    type,
    outputFolder,
    quality: VIDEO_QUALITIES.includes(String(request?.quality)) ? String(request.quality) : 'best',
    format: VIDEO_CONTAINERS.includes(request?.format) ? request.format : 'mp4',
    codec: VIDEO_CODECS.includes(request?.codec) ? request.codec : 'auto',
    allowReencode: Boolean(request?.allowReencode),
    audioFormat: AUDIO_FORMATS.includes(request?.audioFormat) ? request.audioFormat : 'mp3',
    audioQuality: AUDIO_QUALITIES.includes(String(request?.audioQuality)) ? String(request.audioQuality) : '192',
    includeSubtitles: Boolean(request?.includeSubtitles),
    subtitleLang: typeof request?.subtitleLang === 'string' ? request.subtitleLang : 'en.*',
    subtitleFormat: SUBTITLE_FORMATS.includes(request?.subtitleFormat) ? request.subtitleFormat : 'srt',
    subtitleSource: ['manual', 'auto', 'both'].includes(request?.subtitleSource) ? request.subtitleSource : 'manual',
  };
}

function describeFormat(options) {
  if (options.type === DOWNLOAD_TYPE.AUDIO) {
    return `${options.audioFormat.toUpperCase()} · ${options.audioQuality === 'best' ? 'Best' : `${options.audioQuality}k`}`;
  }
  if (options.type === DOWNLOAD_TYPE.SUBTITLES) {
    return `SUB · ${options.subtitleFormat.toUpperCase()}`;
  }
  const res = options.quality === 'best' ? 'Best' : `${options.quality}p`;
  return `${res} · ${options.format.toUpperCase()}`;
}

function cleanText(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 240) : fallback;
}

function pickSafeHttps(url) {
  return typeof url === 'string' && url.startsWith('https://') ? url : null;
}
