// Controls the Settings screen: defaults, concurrency, tool status/updates/repair, and error logs.

import { byId } from './ui-helpers.js';

export function createSettingsView({ getSettings, onSettingsChanged, onDepsUpdated }) {
  const elements = {
    notice: byId('settings-notice'),
    noticeText: byId('settings-notice-text'),
    folderText: byId('settings-folder-text'),
    pickFolderBtn: byId('settings-pick-folder-btn'),
    defaultQuality: byId('settings-default-quality'),
    defaultAudio: byId('settings-default-audio'),
    concurrency: byId('settings-concurrency'),
    platformInfo: byId('tools-platform-info'),
    toolsList: byId('tools-list'),
    updateBtn: byId('tools-update-btn'),
    repairBtn: byId('tools-repair-btn'),
    progressBar: byId('settings-tools-progress-bar'),
    progressText: byId('settings-tools-progress-text'),
    copyLogBtn: byId('copy-log-btn'),
    errorLogBox: byId('error-log-box'),
    appVersion: byId('app-version-label'),
  };

  function showNotice(message, isError = false) {
    elements.notice.hidden = false;
    elements.notice.classList.toggle('notice-error', isError);
    elements.noticeText.textContent = message;
  }

  function applySettingsToForm() {
    const settings = getSettings();
    elements.folderText.textContent = settings.downloadFolder || 'System Downloads folder';
    elements.defaultQuality.value = settings.defaultQuality;
    elements.defaultAudio.value = settings.defaultAudioFormat;
    elements.concurrency.value = String(settings.maxConcurrentDownloads);
  }

  function renderToolStatus(status) {
    elements.platformInfo.textContent = status.platform.supported
      ? `Platform: ${status.platform.os} (${status.platform.arch}) · Estimated tool size: ~${status.totalApproxSizeMb} MB`
      : status.platform.reason;

    elements.toolsList.textContent = '';
    const labels = {
      ytdlp: 'yt-dlp',
      ffmpeg: 'FFmpeg',
      ffprobe: 'FFprobe',
      deno: 'Deno',
    };

    for (const item of status.items) {
      const li = document.createElement('li');
      li.className = 'tool-item';

      const meta = document.createElement('div');
      meta.className = 'tool-item-meta';

      const name = document.createElement('strong');
      name.textContent = labels[item.id] || item.id;

      const version = document.createElement('span');
      version.className = 'muted-text';
      version.textContent = item.version || 'Not installed';

      meta.append(name, version);

      const badge = document.createElement('span');
      badge.className = item.installed ? 'tool-status' : 'tool-status is-missing';
      badge.textContent = item.installed ? 'Ready' : 'Missing';

      li.append(meta, badge);
      elements.toolsList.appendChild(li);
    }
  }

  function showToolProgress(payload) {
    elements.progressBar.hidden = false;
    elements.progressText.hidden = false;
    elements.progressText.textContent = payload.message || '';
    const pct = Number.isFinite(payload.overallPercent) ? payload.overallPercent : payload.percent;
    if (Number.isFinite(pct)) {
      elements.progressBar.value = pct;
    }
  }

  async function refreshLog() {
    const result = await window.omen.getErrorLog();
    if (result.ok) {
      elements.errorLogBox.textContent = result.data || 'No technical errors recorded yet.';
    }
  }

  async function savePartial(partial) {
    const result = await window.omen.updateSettings(partial);
    if (!result.ok) {
      showNotice(result.error, true);
      return;
    }
    onSettingsChanged(result.data);
    applySettingsToForm();
    showNotice('Settings saved.');
  }

  async function runToolAction(actionFn, startMessage) {
    elements.updateBtn.disabled = true;
    elements.repairBtn.disabled = true;
    showToolProgress({ message: startMessage, percent: 5 });

    const result = await actionFn();
    elements.updateBtn.disabled = false;
    elements.repairBtn.disabled = false;

    if (!result.ok) {
      showNotice(result.error, true);
      await refreshLog();
      return;
    }

    renderToolStatus(result.data);
    onDepsUpdated(result.data);
    showNotice('All tools are installed and verified.');
    elements.progressBar.hidden = true;
    elements.progressText.hidden = true;
  }

  function init(appInfo) {
    if (appInfo) {
      elements.appVersion.textContent = `OMEN v${appInfo.version} · Electron ${appInfo.electronVersion}`;
    }

    elements.pickFolderBtn.addEventListener('click', async () => {
      const result = await window.omen.pickFolder(getSettings().downloadFolder);
      if (result.ok && result.data) {
        await savePartial({ downloadFolder: result.data });
      }
    });

    elements.defaultQuality.addEventListener('change', () => {
      savePartial({ defaultQuality: elements.defaultQuality.value });
    });

    elements.defaultAudio.addEventListener('change', () => {
      savePartial({ defaultAudioFormat: elements.defaultAudio.value });
    });

    elements.concurrency.addEventListener('change', () => {
      savePartial({ maxConcurrentDownloads: Number(elements.concurrency.value) });
    });

    elements.updateBtn.addEventListener('click', () => {
      runToolAction(() => window.omen.checkToolUpdates(), 'Checking for tool updates...');
    });

    elements.repairBtn.addEventListener('click', () => {
      runToolAction(() => window.omen.repairTools(), 'Repairing tools...');
    });

    elements.copyLogBtn.addEventListener('click', async () => {
      await refreshLog();
      const copyResult = await window.omen.copyText(elements.errorLogBox.textContent);
      if (copyResult.ok) {
        showNotice('Technical details copied to clipboard.');
      }
    });

    applySettingsToForm();
  }

  return { init, applySettingsToForm, renderToolStatus, showToolProgress, refreshLog };
}
