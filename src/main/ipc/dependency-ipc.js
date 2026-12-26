// Thin IPC handlers for checking, installing, updating, and repairing yt-dlp, FFmpeg, and Deno.

import { IPC_CHANNELS } from '../../shared/constants.js';
import { assertTrustedSender, fail, ok } from '../security.js';

export function registerDependencyIpc(ipcMain, {
  rendererHtmlPath,
  getMainWindow,
  dependencyManager,
  queue,
  logError,
}) {
  let installing = false;

  const sendProgress = (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.DEPS_PROGRESS, payload);
    }
  };

  ipcMain.handle(IPC_CHANNELS.DEPS_GET_STATUS, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const status = await dependencyManager.getStatus();
      return ok(status);
    } catch (error) {
      await logError('deps:get-status', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DEPS_INSTALL_ALL, async (event, options) => {
    return runInstall(event, options, 'deps:install-all');
  });

  ipcMain.handle(IPC_CHANNELS.DEPS_CHECK_UPDATES, async (event) => {
    return runInstall(event, { tools: ['ytdlp', 'ffmpeg', 'deno'] }, 'deps:check-updates');
  });

  ipcMain.handle(IPC_CHANNELS.DEPS_REPAIR, async (event) => {
    return runInstall(event, { tools: ['ytdlp', 'ffmpeg', 'deno'] }, 'deps:repair');
  });

  async function runInstall(event, options, logTag) {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      if (installing) {
        return fail('A tool installation is already running.');
      }
      if (queue.getActiveCount() > 0) {
        return fail('Wait for active downloads to finish before updating or repairing tools.');
      }

      installing = true;
      const status = await dependencyManager.installAll(sendProgress, options);
      return ok(status);
    } catch (error) {
      await logError(logTag, error);
      return fail(error.message || 'Tool installation failed.');
    } finally {
      installing = false;
    }
  }
}
