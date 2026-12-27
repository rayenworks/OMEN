// Renderer startup: loads settings, tool status, and history, and manages top-level navigation
// plus the single one-permission first-run setup screen for all four required tools.

import { createDownloaderView } from './downloader-view.js';
import { createDownloadsView } from './downloads-view.js';
import { createSettingsView } from './settings-view.js';
import { byId, makeIcon, warnIfFontsMissing } from './ui-helpers.js';

const views = {
  downloader: byId('view-downloader'),
  downloads: byId('view-downloads'),
  settings: byId('view-settings'),
};

const navButtons = document.querySelectorAll('.nav-item[data-view]');
const activeCountBadge = byId('nav-active-count');
const toastContainer = byId('toast-container');
const previousDownloadStatuses = new Map();

function showFinishedToast(item) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');

  const icon = makeIcon('icon-check');
  icon.classList.add('toast-icon');

  const body = document.createElement('div');
  body.className = 'toast-body';

  const title = document.createElement('div');
  title.className = 'toast-title';
  title.textContent = 'Download finished';

  const text = document.createElement('div');
  text.className = 'toast-text';
  text.textContent = item.title || item.url || 'Your download is complete.';

  body.append(title, text);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Close notification');
  closeBtn.appendChild(makeIcon('icon-x'));

  let timer = null;
  const dismiss = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    toast.remove();
  };

  closeBtn.addEventListener('click', dismiss);
  timer = setTimeout(dismiss, 5000);

  toast.append(icon, body, closeBtn);
  toastContainer.appendChild(toast);
}

const setup = {
  screen: byId('setup-screen'),
  desc: byId('setup-screen-desc'),
  notice: byId('setup-notice'),
  noticeText: byId('setup-notice-text'),
  list: byId('setup-tools-list'),
  overallBar: byId('setup-overall-bar'),
  overallPercent: byId('setup-overall-percent'),
  overallText: byId('setup-overall-text'),
  installBtn: byId('setup-install-btn'),
  cancelBtn: byId('setup-cancel-btn'),
  rows: new Map(),
  isInstalling: false,
  failedTools: [],
  attemptCount: 0,
  dismissed: false,
  activeView: 'downloader',
  lastStatus: null,
};

let currentSettings = {
  downloadFolder: '',
  defaultQuality: 'best',
  defaultVideoFormat: 'mp4',
  defaultAudioFormat: 'mp3',
  defaultAudioQuality: '192',
  maxConcurrentDownloads: 2,
};

function switchView(viewName) {
  setup.activeView = viewName;
  setup.screen.hidden = true;
  for (const [name, panel] of Object.entries(views)) {
    panel.hidden = name !== viewName;
  }
  for (const button of navButtons) {
    const isActive = button.getAttribute('data-view') === viewName;
    button.classList.toggle('is-active', isActive);
    if (isActive) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  }
  if (viewName === 'settings') {
    settingsView.refreshLog();
  }
}

function showSetupScreen(status) {
  setup.lastStatus = status;
  setup.screen.hidden = false;
  for (const panel of Object.values(views)) {
    panel.hidden = true;
  }

  if (!status.platform.supported) {
    setup.desc.textContent = status.platform.reason;
    setup.installBtn.disabled = true;
  } else {
    setup.desc.textContent =
      `OMEN needs these free tools (~${status.totalApproxSizeMb} MB total). Click "Install all" once to download, verify (SHA-256), unpack, and check all missing tools into your app data folder over HTTPS. No administrator rights are required.`;
    setup.installBtn.disabled = false;
  }

  renderSetupRows(status.items || []);
  updateOverallProgress(computeInitialOverall(status.items || []), '');
}

function renderSetupRows(items) {
  setup.list.textContent = '';
  setup.rows.clear();

  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'setup-tool-item';

    const top = document.createElement('div');
    top.className = 'setup-tool-top';

    const name = document.createElement('span');
    name.className = 'setup-tool-name';
    name.textContent = item.label || item.id;

    const statusBadge = document.createElement('span');
    statusBadge.className = item.installed ? 'setup-tool-status is-ready' : 'setup-tool-status';
    statusBadge.textContent = item.installed ? 'Already installed' : 'Waiting';

    top.append(name, statusBadge);

    const meta = document.createElement('p');
    meta.className = 'setup-tool-meta';
    meta.textContent = `Source: ${item.sourceLabel || 'Unknown'} · Size: ${item.sizeLabel || 'Unknown'} · License: ${item.license || 'Unknown'}`;

    const bar = document.createElement('progress');
    bar.className = 'progress-bar';
    bar.max = 100;
    bar.value = item.installed ? 100 : 0;
    bar.setAttribute('aria-label', `${item.label || item.id} install progress`);

    const errorLine = document.createElement('p');
    errorLine.className = 'setup-tool-error';
    errorLine.hidden = true;

    li.append(top, meta, bar, errorLine);
    setup.list.appendChild(li);
    setup.rows.set(item.id, { statusBadge, bar, errorLine });
  }
}

function computeInitialOverall(items) {
  if (!items.length) return 0;
  const ready = items.filter((item) => item.installed).length;
  return Math.round((ready / items.length) * 100);
}

function updateOverallProgress(percent, message) {
  if (Number.isFinite(percent)) {
    setup.overallBar.value = Math.min(100, Math.max(0, percent));
    setup.overallPercent.textContent = `${Math.round(setup.overallBar.value)}%`;
  }
  if (typeof message === 'string') {
    setup.overallText.textContent = message;
  }
}

function handleSetupProgress(payload) {
  if (Number.isFinite(payload.overallPercent)) {
    updateOverallProgress(payload.overallPercent, payload.message || '');
  }
  const row = setup.rows.get(payload.tool);
  if (!row) return;

  const labels = {
    downloading: 'Downloading',
    verifying: 'Verifying SHA-256',
    installing: 'Unpacking & checking',
    done: 'Installed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };
  row.statusBadge.textContent = labels[payload.stage] || 'Working';
  row.statusBadge.classList.toggle('is-error', payload.stage === 'failed' || payload.stage === 'cancelled');
  row.statusBadge.classList.toggle('is-ready', payload.stage === 'done');

  if (Number.isFinite(payload.percent)) {
    row.bar.value = Math.min(100, Math.max(0, payload.percent));
  }

  if (payload.stage === 'failed' && payload.error) {
    row.errorLine.hidden = false;
    row.errorLine.textContent = payload.error;
  } else if (payload.stage !== 'failed') {
    row.errorLine.hidden = true;
    row.errorLine.textContent = '';
  }
}

function updateSetupFromStatus(status) {
  setup.lastStatus = status;
  if (status.allInstalled) {
    setup.failedTools = [];
    setup.notice.hidden = true;
    if (!setup.screen.hidden) {
      switchView(setup.activeView);
    }
    return;
  }
  if (!setup.dismissed) {
    showSetupScreen(status);
  }
}

async function runSetupInstall() {
  if (setup.isInstalling) return;
  setup.isInstalling = true;
  setup.attemptCount += 1;
  const attempt = setup.attemptCount;
  setup.notice.hidden = true;
  setup.installBtn.disabled = true;
  setup.cancelBtn.disabled = false;

  const tools = setup.failedTools.length > 0 ? [...setup.failedTools] : undefined;
  const targetIds = tools || [...setup.rows.keys()];
  for (const id of targetIds) {
    const row = setup.rows.get(id);
    if (row && !row.statusBadge.classList.contains('is-ready')) {
      row.statusBadge.textContent = attempt > 1 ? `Retrying (attempt ${attempt})` : 'Starting';
      row.statusBadge.classList.remove('is-error');
      row.errorLine.hidden = true;
      row.errorLine.textContent = '';
    }
  }
  updateOverallProgress(undefined, attempt > 1 ? `Retrying failed tools (attempt ${attempt})...` : 'Starting tool setup...');

  const result = await window.omen.installTools(tools ? { tools } : undefined);

  setup.isInstalling = false;
  setup.installBtn.disabled = false;

  if (!result.ok) {
    const message = `Attempt ${attempt} failed: ${result.error}`;
    setup.notice.hidden = false;
    setup.noticeText.textContent = message;
    updateOverallProgress(undefined, message);
    await settingsView.refreshLog();
    return;
  }

  const data = result.data;
  settingsView.renderToolStatus(data);

  if (data.allInstalled) {
    setup.failedTools = [];
    updateOverallProgress(100, 'All tools are installed and ready.');
    switchView(setup.activeView);
    return;
  }

  setup.failedTools = Array.isArray(data.failedTools) ? data.failedTools : [];
  if (data.cancelled) {
    const message = `Attempt ${attempt} cancelled. Any tools that finished installing were kept.`;
    setup.notice.hidden = false;
    setup.noticeText.textContent = message;
    updateOverallProgress(undefined, message);
    setup.installBtn.textContent = setup.failedTools.length > 0 ? 'Retry failed' : 'Install all';
    return;
  }

  if (setup.failedTools.length > 0) {
    const details = setup.failedTools
      .map((id) => {
        const label = data.metadata?.[id]?.label || id;
        const reason = data.results?.[id]?.error || 'Installation failed.';
        return `${label}: ${reason}`;
      })
      .join(' | ');
    const message = `Attempt ${attempt} failed — ${details}. Working tools were kept.`;
    setup.notice.hidden = false;
    setup.noticeText.textContent = message;
    updateOverallProgress(undefined, `Attempt ${attempt} finished with errors.`);
    setup.installBtn.textContent = 'Retry failed';
    await settingsView.refreshLog();
  }
}

function updateActiveBadge(count) {
  if (count > 0) {
    activeCountBadge.hidden = false;
    activeCountBadge.textContent = `(${count})`;
  } else {
    activeCountBadge.hidden = true;
    activeCountBadge.textContent = '';
  }
}

const downloaderView = createDownloaderView({
  getSettings: () => currentSettings,
  onJobStarted: () => switchView('downloads'),
  onShowErrorLog: async () => {
    await settingsView.refreshLog();
    switchView('settings');
  },
});

const downloadsView = createDownloadsView({
  onActiveCountChange: updateActiveBadge,
});

const settingsView = createSettingsView({
  getSettings: () => currentSettings,
  onSettingsChanged: (updated) => {
    currentSettings = updated;
    downloaderView.syncSettingsDefaults();
  },
  onDepsUpdated: updateSetupFromStatus,
});

async function startRenderer() {
  warnIfFontsMissing();

  for (const button of navButtons) {
    button.addEventListener('click', () => {
      switchView(button.getAttribute('data-view'));
    });
  }

  setup.installBtn.addEventListener('click', runSetupInstall);
  setup.cancelBtn.addEventListener('click', async () => {
    if (setup.isInstalling) {
      setup.cancelBtn.disabled = true;
      updateOverallProgress(undefined, 'Cancelling...');
      await window.omen.cancelToolInstall();
      setup.cancelBtn.disabled = false;
      return;
    }
    setup.dismissed = true;
    switchView(setup.activeView);
  });

  const [appInfoRes, settingsRes, depsRes, downloadsRes] = await Promise.all([
    window.omen.getAppInfo(),
    window.omen.getSettings(),
    window.omen.getDepsStatus(),
    window.omen.listDownloads(),
  ]);

  if (settingsRes.ok) {
    currentSettings = settingsRes.data;
  }

  downloaderView.init();
  downloadsView.init();
  settingsView.init(appInfoRes.ok ? appInfoRes.data : null);

  if (depsRes.ok) {
    settingsView.renderToolStatus(depsRes.data);
    updateSetupFromStatus(depsRes.data);
  }

  if (downloadsRes.ok) {
    for (const item of downloadsRes.data) {
      previousDownloadStatuses.set(item.id, item.status);
    }
    downloadsView.renderAll(downloadsRes.data);
  }

  window.omen.onDownloadUpdated((payload) => {
    downloadsView.update(payload);

    const changed = payload?.item;
    if (changed) {
      const previousStatus = previousDownloadStatuses.get(changed.id);
      previousDownloadStatuses.set(changed.id, changed.status);
      if (changed.status === 'completed' && previousStatus !== 'completed') {
        showFinishedToast(changed);
      }
    } else if (Array.isArray(payload?.items)) {
      const validIds = new Set(payload.items.map((item) => item.id));
      for (const id of previousDownloadStatuses.keys()) {
        if (!validIds.has(id)) previousDownloadStatuses.delete(id);
      }
    }
  });

  window.omen.onDepsProgress((payload) => {
    settingsView.showToolProgress(payload);
    if (!setup.screen.hidden) {
      handleSetupProgress(payload);
    }
  });
}

startRenderer();
