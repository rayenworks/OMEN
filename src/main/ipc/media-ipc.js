// Thin IPC handler for inspecting media URLs via yt-dlp.

import path from 'node:path';
import { IPC_CHANNELS } from '../../shared/constants.js';
import { inspectMedia } from '../../services/downloader/inspect-media.js';
import { assertTrustedSender, fail, ok } from '../security.js';

export function registerMediaIpc(ipcMain, { rendererHtmlPath, dependencyManager, logError }) {
  ipcMain.handle(IPC_CHANNELS.MEDIA_INSPECT, async (event, rawUrl) => {
    try {
      assertTrustedSender(event, rendererHtmlPath);
      const status = await dependencyManager.getStatus();
      if (!status.allInstalled) {
        return fail('Required tools are missing. Open Settings to install them first.');
      }

      const paths = dependencyManager.getPaths();
      const result = await inspectMedia(rawUrl, {
        ytdlp: paths.ytdlp,
        ffmpegDir: path.dirname(paths.ffmpeg),
        deno: paths.deno,
      });
      return ok(result);
    } catch (error) {
      await logError('media:inspect', error);
      return fail(error.message || 'Could not inspect that link.');
    }
  });
}
