// Thin IPC handlers for checking, installing, cancelling, updating, and repairing OMEN tools.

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
  let activeController = null;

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
    const tools = Array.isArray(options?.tools) ? options.tools : undefined;
    return runInstall(event, { tools, force: false }, 'deps:install-all');
  });

  ipcMain.handle(IPC_CHANNELS.DEPS_CANCEL, async (event) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      if (activeController) {
        activeController.abort();
      }
      return ok(true);
    } catch (error) {
      await logError('deps:cancel', error);
      return fail(error.message);
    }
  });

  ipcMain.handle(IPC_CHANNELS.DEPS_CHECK_UPDATES, async (event) => {
    return runInstall(
      event,
      { tools: ['ytdlp', 'ffmpeg', 'ffprobe', 'deno'], force: true },
      'deps:check-updates'
    );
  });

  ipcMain.handle(IPC_CHANNELS.DEPS_REPAIR, async (event) => {
    return runInstall(
      event,
      { tools: ['ytdlp', 'ffmpeg', 'ffprobe', 'deno'], force: true },
      'deps:repair'
    );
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
      activeController = new AbortController();
      const result = await dependencyManager.installAll(sendProgress, {
        ...options,
        signal: activeController.signal,
      });

      if (Array.isArray(result.failedTools) && result.failedTools.length > 0) {
        const details = result.failedTools
          .map((id) => `${id}: ${result.results[id]?.error || 'failed'}`)
          .join('\n');
        await logError(logTag, new Error(details));
      }

      return ok(result);
    } catch (error) {
      await logError(logTag, error);
      return fail(error.message || 'Tool installation failed.');
    } finally {
      installing = false;
      activeController = null;
    }
  }
}
