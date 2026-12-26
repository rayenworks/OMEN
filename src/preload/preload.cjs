// Sandboxed preload bridge (CommonJS because Electron sandboxed preloads cannot use ES Module imports).
// Exposes only named methods on window.omen; never exposes ipcRenderer itself.

const { contextBridge, ipcRenderer } = require('electron');

// Must stay identical to IPC_CHANNELS in src/shared/constants.js (verified by tests/ipc-channels.test.js).
const IPC_CHANNELS = Object.freeze({
  APP_GET_INFO: 'app:get-info',
  APP_COPY_TEXT: 'app:copy-text',
  APP_GET_ERROR_LOG: 'app:get-error-log',

  DEPS_GET_STATUS: 'deps:get-status',
  DEPS_INSTALL_ALL: 'deps:install-all',
  DEPS_CANCEL: 'deps:cancel',
  DEPS_CHECK_UPDATES: 'deps:check-updates',
  DEPS_REPAIR: 'deps:repair',
  DEPS_PROGRESS: 'deps:progress',

  MEDIA_INSPECT: 'media:inspect',

  DOWNLOAD_START: 'download:start',
  DOWNLOAD_START_PLAYLIST: 'download:start-playlist',
  DOWNLOAD_LIST: 'download:list',
  DOWNLOAD_CANCEL: 'download:cancel',
  DOWNLOAD_RETRY: 'download:retry',
  DOWNLOAD_REMOVE: 'download:remove',
  DOWNLOAD_CLEAR_FINISHED: 'download:clear-finished',
  DOWNLOAD_OPEN_FILE: 'download:open-file',
  DOWNLOAD_OPEN_FOLDER: 'download:open-folder',
  DOWNLOAD_PICK_FOLDER: 'download:pick-folder',
  DOWNLOAD_UPDATED: 'download:updated',

  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
});

function subscribe(channel, callback) {
  if (typeof callback !== 'function') {
    return () => {};
  }
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('omen', Object.freeze({
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO),
  copyText: (text) => ipcRenderer.invoke(IPC_CHANNELS.APP_COPY_TEXT, text),
  getErrorLog: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_ERROR_LOG),

  getDepsStatus: () => ipcRenderer.invoke(IPC_CHANNELS.DEPS_GET_STATUS),
  installTools: (options) => ipcRenderer.invoke(IPC_CHANNELS.DEPS_INSTALL_ALL, options),
  cancelToolInstall: () => ipcRenderer.invoke(IPC_CHANNELS.DEPS_CANCEL),
  checkToolUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.DEPS_CHECK_UPDATES),
  repairTools: () => ipcRenderer.invoke(IPC_CHANNELS.DEPS_REPAIR),
  onDepsProgress: (callback) => subscribe(IPC_CHANNELS.DEPS_PROGRESS, callback),

  inspectMedia: (url) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_INSPECT, url),

  startDownload: (request) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_START, request),
  startPlaylistDownload: (request) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_START_PLAYLIST, request),
  listDownloads: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_LIST),
  cancelDownload: (id) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_CANCEL, id),
  retryDownload: (id) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_RETRY, id),
  removeDownload: (id) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_REMOVE, id),
  clearFinishedDownloads: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_CLEAR_FINISHED),
  openDownloadFile: (id) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_OPEN_FILE, id),
  openDownloadFolder: (id) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_OPEN_FOLDER, id),
  pickFolder: (initialPath) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_PICK_FOLDER, initialPath),
  onDownloadUpdated: (callback) => subscribe(IPC_CHANNELS.DOWNLOAD_UPDATED, callback),

  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  updateSettings: (partial) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, partial),
}));
