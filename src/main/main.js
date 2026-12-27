// Main Electron entry point: creates the secure window, initializes stores/services, and registers IPC.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, Notification, app, dialog, ipcMain, session } from 'electron';
import { APP_NAME, IPC_CHANNELS } from '../shared/constants.js';
import { createDependencyManager } from '../services/dependencies/install-tools.js';
import { createDownloadQueue } from '../services/downloader/download-queue.js';
import { createDownloadRunner } from '../services/downloader/run-download.js';
import { createHistoryStore } from '../services/storage/history-store.js';
import { appendLogEntry } from '../services/storage/json-file.js';
import { createSettingsStore } from '../services/storage/settings-store.js';
import { registerDependencyIpc } from './ipc/dependency-ipc.js';
import { registerDownloadIpc } from './ipc/download-ipc.js';
import { registerMediaIpc } from './ipc/media-ipc.js';
import { registerSettingsIpc } from './ipc/settings-ipc.js';
import { applySessionSecurity, applyWindowSecurity } from './security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const RENDERER_HTML = path.join(PROJECT_ROOT, 'src/renderer/index.html');
const PRELOAD_PATH = path.join(PROJECT_ROOT, 'src/preload/preload.cjs');
const WINDOW_ICON = path.join(PROJECT_ROOT, 'assets/icons/icon.png');
const APP_USER_MODEL_ID = 'org.omen.downloader';

// Windows requires an AppUserModelId so native toast notifications can be displayed.
app.setAppUserModelId(APP_USER_MODEL_ID);

let mainWindow = null;
let allowQuit = false;
let runner = null;
let queue = null;
const activeNotifications = new Set();

function showFinishedNotification(item) {
  if (!Notification.isSupported()) {
    return;
  }

  const notification = new Notification({
    title: 'Download finished',
    body: item.title || item.url || 'Your download is complete.',
    icon: WINDOW_ICON,
  });

  // Keep a reference until closed so Windows does not garbage-collect it before click.
  activeNotifications.add(notification);

  const release = () => activeNotifications.delete(notification);
  notification.on('close', release);
  notification.on('click', () => {
    release();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  notification.show();
}

async function startApp() {
  const userDataDir = app.getPath('userData');
  const logPath = path.join(userDataDir, 'logs', 'omen.log');

  const logError = async (context, error) => {
    const details = error?.technical || error?.stack || error?.message || String(error);
    console.error(`[${context}]`, details);
    await appendLogEntry(logPath, `[${context}] ${details}`).catch(() => {});
  };

  const readErrorLog = async () => {
    try {
      const text = await fs.readFile(logPath, 'utf8');
      return text.slice(-12000);
    } catch {
      return 'No technical errors recorded yet.';
    }
  };

  const settingsStore = createSettingsStore(userDataDir, app.getPath('downloads'));
  const settings = await settingsStore.load();

  const historyStore = createHistoryStore(userDataDir);
  const initialHistory = await historyStore.load();
  const previousStatuses = new Map(initialHistory.map((item) => [item.id, item.status]));

  const dependencyManager = createDependencyManager(userDataDir);
  runner = createDownloadRunner(() => dependencyManager.getPaths());

  const saveHistorySoon = (() => {
    let timer = null;
    return (items) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        historyStore.save(items).catch((err) => logError('history:save', err));
      }, 200);
    };
  })();

  queue = createDownloadQueue({
    initialItems: initialHistory,
    maxConcurrent: settings.maxConcurrentDownloads,
    startTask: (job, onProgress) => runner.start(job, onProgress),
    cancelTask: (jobId) => runner.cancel(jobId),
    onChange: (changedItem, allItems) => {
      saveHistorySoon(allItems);

      if (changedItem) {
        const previousStatus = previousStatuses.get(changedItem.id);
        previousStatuses.set(changedItem.id, changedItem.status);
        if (changedItem.status === 'completed' && previousStatus !== 'completed') {
          showFinishedNotification(changedItem);
        }
      } else {
        const validIds = new Set(allItems.map((item) => item.id));
        for (const id of previousStatuses.keys()) {
          if (!validIds.has(id)) previousStatuses.delete(id);
        }
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.DOWNLOAD_UPDATED, {
          item: changedItem,
          items: allItems,
        });
      }
    },
  });

  applySessionSecurity(session.defaultSession);

  const appInfo = {
    name: APP_NAME,
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    userDataDir,
  };

  const sharedDeps = {
    rendererHtmlPath: RENDERER_HTML,
    getMainWindow: () => mainWindow,
    settingsStore,
    dependencyManager,
    queue,
    appInfo,
    readErrorLog,
    logError,
  };

  registerMediaIpc(ipcMain, sharedDeps);
  registerDownloadIpc(ipcMain, sharedDeps);
  registerSettingsIpc(ipcMain, sharedDeps);
  registerDependencyIpc(ipcMain, sharedDeps);

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 780,
    minWidth: 720,
    minHeight: 600,
    title: APP_NAME,
    backgroundColor: '#1C1917',
    icon: WINDOW_ICON,
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  applyWindowSecurity(mainWindow, RENDERER_HTML);
  mainWindow.loadFile(RENDERER_HTML);

  mainWindow.on('close', (event) => {
    if (allowQuit || !queue || queue.getActiveCount() === 0) {
      return;
    }

    event.preventDefault();
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: ['Keep downloading', 'Stop and quit'],
      defaultId: 0,
      cancelId: 0,
      title: 'Active downloads',
      message: 'Downloads are still running.',
      detail: 'If you quit now, active downloads will be stopped and marked as failed so you can retry them later.',
    });

    if (choice === 1) {
      allowQuit = true;
      if (runner) runner.stopAll();
      app.quit();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(startApp);

app.on('before-quit', () => {
  if (runner) {
    runner.stopAll();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
