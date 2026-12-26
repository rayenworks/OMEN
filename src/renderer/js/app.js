// Renderer startup: loads settings, tool status, and history, and manages top-level navigation.

import { createDownloaderView } from './downloader-view.js';
import { createDownloadsView } from './downloads-view.js';
import { createSettingsView } from './settings-view.js';
import { byId, warnIfFontsMissing } from './ui-helpers.js';

const views = {
  downloader: byId('view-downloader'),
  downloads: byId('view-downloads'),
  settings: byId('view-settings'),
};

const navButtons = document.querySelectorAll('.nav-item[data-view]');
const activeCountBadge = byId('nav-active-count');
const setupBanner = byId('setup-banner');
const setupDesc = byId('setup-banner-desc');
const setupInstallBtn = byId('setup-install-btn');
const setupSettingsBtn = byId('setup-open-settings-btn');
const setupProgressBar = byId('setup-progress-bar');
const setupProgressText = byId('setup-progress-text');

let currentSettings = {
  downloadFolder: '',
  defaultQuality: 'best',
  defaultVideoFormat: 'mp4',
  defaultAudioFormat: 'mp3',
  defaultAudioQuality: '192',
  maxConcurrentDownloads: 2,
};

function switchView(viewName) {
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

function updateActiveBadge(count) {
  if (count > 0) {
    activeCountBadge.hidden = false;
    activeCountBadge.textContent = `(${count})`;
  } else {
    activeCountBadge.hidden = true;
    activeCountBadge.textContent = '';
  }
}

function updateSetupBanner(status) {
  if (status.allInstalled) {
    setupBanner.hidden = true;
    return;
  }

  setupBanner.hidden = false;
  if (!status.platform.supported) {
    setupDesc.textContent = status.platform.reason;
    setupInstallBtn.disabled = true;
    return;
  }

  setupDesc.textContent = `OMEN needs yt-dlp, FFmpeg, FFprobe, and Deno (~${status.totalApproxSizeMb} MB total). They are downloaded over HTTPS from official sources and stored in your app data folder.`;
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
  onDepsUpdated: updateSetupBanner,
});

async function startRenderer() {
  warnIfFontsMissing();

  for (const button of navButtons) {
    button.addEventListener('click', () => {
      switchView(button.getAttribute('data-view'));
    });
  }

  setupSettingsBtn.addEventListener('click', () => switchView('settings'));
  setupInstallBtn.addEventListener('click', async () => {
    setupInstallBtn.disabled = true;
    setupProgressBar.hidden = false;
    setupProgressText.hidden = false;
    setupProgressText.textContent = 'Starting download...';

    const result = await window.omen.installTools();
    setupInstallBtn.disabled = false;

    if (!result.ok) {
      setupProgressText.textContent = result.error;
      await settingsView.refreshLog();
      return;
    }

    settingsView.renderToolStatus(result.data);
    updateSetupBanner(result.data);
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
    updateSetupBanner(depsRes.data);
  }

  if (downloadsRes.ok) {
    downloadsView.renderAll(downloadsRes.data);
  }

  window.omen.onDownloadUpdated((payload) => {
    downloadsView.update(payload);
  });

  window.omen.onDepsProgress((payload) => {
    settingsView.showToolProgress(payload);
    if (!setupBanner.hidden) {
      setupProgressBar.hidden = false;
      setupProgressText.hidden = false;
      setupProgressText.textContent = payload.message || '';
      if (Number.isFinite(payload.percent)) {
        setupProgressBar.value = payload.percent;
      }
    }
  });
}

startRenderer();
