// Thin IPC handlers for reading and updating user settings and copying technical logs.

import { clipboard } from 'electron';
import { IPC_CHANNELS } from '../../shared/constants.js';
import { assertTrustedSender, fail, ok } from '../security.js';

export function registerSettingsIpc(ipcMain, {
  rendererHtmlPath,
  settingsStore,
  queue,
  appInfo,
  readErrorLog,
  logError,
}) {
  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      return ok(appInfo);
    } catch (error) {
      await logError('app:get-info', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.APP_COPY_TEXT, async (event, text) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      if (typeof text !== 'string') return fail('Nothing to copy.');
      clipboard.writeText(text.slice(0, 50000));
      return ok(true);
    } catch (error) {
      await logError('app:copy-text', error);
      return fail('Could not copy text to the clipboard.');
    }
  });

  ipcMain.handle(IPC_CHANNELS.APP_GET_ERROR_LOG, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const text = await readErrorLog();
      return ok(text);
    } catch (error) {
      await logError('app:get-error-log', error);
      return fail('Could not read the local log file.');
    }
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      return ok(settingsStore.get());
    } catch (error) {
      await logError('settings:get', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (event, partial) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const updated = await settingsStore.update(partial);
      queue.setMaxConcurrent(updated.maxConcurrentDownloads);
      return ok(updated);
    } catch (error) {
      await logError('settings:update', error);
      return fail(error.message);
    }
  });
}
