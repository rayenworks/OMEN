// Controls the Downloader screen: link analysis, preview, format rules, playlists, and starting jobs.

import { byId, formatDuration, setActiveOptionButton, shortenFolderName } from './ui-helpers.js';

export function createDownloaderView({ getSettings, onJobStarted, onShowErrorLog }) {
  const state = {
    url: '',
    type: 'video',
    quality: 'best',
    format: 'mp4',
    audioFormat: 'mp3',
    audioQuality: '192',
    subtitleFormat: 'srt',
    outputFolder: '',
    inspected: null,
    selectedPlaylistIds: new Set(),
  };

  const elements = {
    form: byId('inspect-form'),
    urlInput: byId('url-input'),
    analyzeBtn: byId('analyze-btn'),
    notice: byId('downloader-notice'),
    noticeText: byId('downloader-notice-text'),
    copyErrorBtn: byId('copy-error-btn'),
    thumbPlaceholder: byId('preview-thumb-placeholder'),
    thumbImg: byId('preview-thumb-img'),
    title: byId('preview-title'),
    sub: byId('preview-sub'),
    playlistBox: byId('playlist-box'),
    playlistSummary: byId('playlist-summary'),
    playlistItems: byId('playlist-items'),
    playlistAll: byId('playlist-select-all'),
    playlistNone: byId('playlist-select-none'),
    optionsVideo: byId('options-video'),
    optionsAudio: byId('options-audio'),
    optionsSubtitles: byId('options-subtitles'),
    qualityButtons: byId('quality-buttons'),
    videoFormatButtons: byId('video-format-buttons'),
    audioFormatButtons: byId('audio-format-buttons'),
    audioQualitySelect: byId('audio-quality-select'),
    subFormatButtons: byId('sub-format-buttons'),
    subLangSelect: byId('sub-lang-select'),
    subSourceSelect: byId('sub-source-select'),
    embedSubLang: byId('embed-sub-lang'),
    includeSubsCheckbox: byId('include-subs-checkbox'),
    codecSelect: byId('codec-select'),
    compatWarning: byId('compat-warning'),
    advancedToggle: byId('advanced-toggle'),
    advancedPanel: byId('advanced-panel'),
    pickFolderBtn: byId('pick-folder-btn'),
    folderLabel: byId('save-folder-label'),
    downloadBtn: byId('download-btn'),
  };

  function showNotice(message, isError = false, showCopy = false) {
    elements.notice.hidden = false;
    elements.notice.classList.toggle('notice-error', isError);
    elements.noticeText.textContent = message;
    elements.copyErrorBtn.hidden = !showCopy;
  }

  function clearNotice() {
    elements.notice.hidden = true;
    elements.noticeText.textContent = '';
    elements.copyErrorBtn.hidden = true;
  }

  function syncSettingsDefaults() {
    const settings = getSettings();
    if (!state.outputFolder && settings.downloadFolder) {
      state.outputFolder = settings.downloadFolder;
    }
    state.quality = settings.defaultQuality || state.quality;
    state.format = settings.defaultVideoFormat || state.format;
    state.audioFormat = settings.defaultAudioFormat || state.audioFormat;
    state.audioQuality = settings.defaultAudioQuality || state.audioQuality;

    setActiveOptionButton(elements.qualityButtons, 'data-quality', state.quality);
    setActiveOptionButton(elements.videoFormatButtons, 'data-format', state.format);
    setActiveOptionButton(elements.audioFormatButtons, 'data-audio-format', state.audioFormat);
    elements.audioQualitySelect.value = state.audioQuality;
    updateFolderLabel();
  }

  function updateFolderLabel() {
    const name = shortenFolderName(state.outputFolder || getSettings().downloadFolder);
    elements.folderLabel.textContent = `Save to: ${name}`;
  }

  function setType(type) {
    state.type = type;
    const typeContainer = document.querySelector('[aria-label="Download type"]');
    setActiveOptionButton(typeContainer, 'data-type', type);
    elements.optionsVideo.hidden = type !== 'video';
    elements.optionsAudio.hidden = type !== 'audio';
    elements.optionsSubtitles.hidden = type !== 'subtitles';
    updateCompatibilityHint();
  }

  function updateCompatibilityHint() {
    const codec = elements.codecSelect.value;
    const format = state.format;
    const warnings = [];

    if (format === 'webm' && (codec === 'h264' || codec === 'h265')) {
      warnings.push('WebM does not support H.264 or H.265 without slow re-encoding. Choose MP4 or MKV.');
    } else if (format === 'mp4' && codec === 'vp9') {
      warnings.push('VP9 inside MP4 has limited player support. MKV or WebM works better.');
    }

    if (format === 'webm' && elements.includeSubsCheckbox.checked) {
      warnings.push('Embedding subtitles is skipped for WebM. Choose MP4 or MKV to embed subtitles.');
    }

    if (state.inspected?.kind === 'video' && codec !== 'auto') {
      const hasCodec = checkCodecAvailable(state.inspected.formats, codec);
      if (!hasCodec) {
        warnings.push(`This link does not provide ${codec.toUpperCase()} directly; yt-dlp will fall back or need re-encoding.`);
      }
    }

    elements.compatWarning.hidden = warnings.length === 0;
    elements.compatWarning.textContent = warnings.join(' ');
  }

  function checkCodecAvailable(formats = [], codec) {
    const patterns = { h264: /^avc1/i, h265: /^(hev1|hvc1)/i, av1: /^av01/i, vp9: /^vp0?9/i };
    const regex = patterns[codec];
    if (!regex) return true;
    return formats.some((item) => item.vcodec && regex.test(item.vcodec));
  }

  function applyResolutionAvailability(heights = []) {
    const maxHeight = heights.length > 0 ? Math.max(...heights) : 0;
    for (const button of elements.qualityButtons.querySelectorAll('button')) {
      const value = button.getAttribute('data-quality');
      if (value === 'best' || maxHeight === 0) {
        button.disabled = false;
        button.title = '';
        continue;
      }
      const numeric = Number(value);
      const unavailable = numeric > maxHeight;
      button.disabled = unavailable;
      button.title = unavailable ? `Not available (highest source is ${maxHeight}p)` : '';
    }
  }

  function populateSubtitleOptions(subtitles) {
    const combined = [
      ...(subtitles?.manual || []),
      ...(subtitles?.auto || []),
    ];
    const unique = new Map();
    for (const entry of combined) {
      if (!unique.has(entry.code)) {
        unique.set(entry.code, entry.label);
      }
    }

    for (const select of [elements.subLangSelect, elements.embedSubLang]) {
      select.textContent = '';
      if (unique.size === 0) {
        const option = document.createElement('option');
        option.value = 'en.*';
        option.textContent = 'English (default)';
        select.appendChild(option);
        continue;
      }
      for (const [code, label] of unique.entries()) {
        const option = document.createElement('option');
        option.value = code;
        option.textContent = label;
        select.appendChild(option);
      }
    }
  }

  function renderPreview(data) {
    state.inspected = data;
    state.url = data.url;
    elements.title.textContent = data.title;

    if (data.thumbnail && data.thumbnail.startsWith('https://')) {
      elements.thumbImg.src = data.thumbnail;
      elements.thumbImg.alt = data.title;
      elements.thumbImg.hidden = false;
      elements.thumbPlaceholder.hidden = true;
    } else {
      elements.thumbImg.hidden = true;
      elements.thumbPlaceholder.hidden = false;
      elements.thumbPlaceholder.textContent = 'No thumbnail';
    }

    if (data.kind === 'playlist') {
      elements.sub.textContent = `${data.channel} · ${data.itemCount} items`;
      renderPlaylist(data);
      applyResolutionAvailability([]);
    } else {
      const durationText = formatDuration(data.duration);
      const maxRes = data.heights?.length ? ` · Up to ${Math.max(...data.heights)}p` : '';
      elements.sub.textContent = `${data.channel} · ${durationText}${maxRes}`;
      elements.playlistBox.hidden = true;
      applyResolutionAvailability(data.heights || []);
      populateSubtitleOptions(data.subtitles);
    }

    updateCompatibilityHint();
  }

  function renderPlaylist(playlist) {
    state.selectedPlaylistIds = new Set(playlist.entries.map((entry) => entry.id));
    elements.playlistBox.hidden = false;
    elements.playlistItems.textContent = '';
    updatePlaylistSummary(playlist.entries.length);

    for (const entry of playlist.entries) {
      const li = document.createElement('li');
      li.className = 'playlist-item';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      checkbox.dataset.entryId = entry.id;
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          state.selectedPlaylistIds.add(entry.id);
        } else {
          state.selectedPlaylistIds.delete(entry.id);
        }
        updatePlaylistSummary(playlist.entries.length);
      });

      const title = document.createElement('span');
      title.className = 'playlist-item-title';
      title.textContent = `${entry.index}. ${entry.title}`;

      const duration = document.createElement('span');
      duration.className = 'muted-text';
      duration.textContent = entry.duration ? formatDuration(entry.duration) : '';

      li.append(checkbox, title, duration);
      elements.playlistItems.appendChild(li);
    }
  }

  function updatePlaylistSummary(totalCount) {
    elements.playlistSummary.textContent = `Playlist items (${state.selectedPlaylistIds.size} of ${totalCount} selected)`;
  }

  function buildRequestOptions(url) {
    return {
      url,
      type: state.type,
      outputFolder: state.outputFolder || getSettings().downloadFolder,
      quality: state.quality,
      format: state.format,
      codec: elements.codecSelect.value,
      allowReencode: false,
      audioFormat: state.audioFormat,
      audioQuality: elements.audioQualitySelect.value,
      includeSubtitles: elements.includeSubsCheckbox.checked,
      subtitleLang: state.type === 'subtitles' ? elements.subLangSelect.value : elements.embedSubLang.value,
      subtitleFormat: state.subtitleFormat,
      subtitleSource: elements.subSourceSelect.value,
    };
  }

  async function handleInspect(event) {
    event.preventDefault();
    clearNotice();

    const rawUrl = elements.urlInput.value.trim();
    if (!rawUrl) {
      showNotice('Paste a link before clicking Analyze.', true);
      elements.urlInput.focus();
      return;
    }

    elements.analyzeBtn.disabled = true;
    elements.analyzeBtn.textContent = 'Analyzing...';
    const result = await window.omen.inspectMedia(rawUrl);
    elements.analyzeBtn.disabled = false;
    elements.analyzeBtn.textContent = 'Analyze';

    if (!result.ok) {
      showNotice(result.error, true, true);
      return;
    }
    renderPreview(result.data);
  }

  async function handleDownload() {
    clearNotice();
    const rawUrl = elements.urlInput.value.trim() || state.url;
    if (!rawUrl) {
      showNotice('Paste a link first so OMEN knows what to download.', true);
      elements.urlInput.focus();
      return;
    }

    elements.downloadBtn.disabled = true;
    let result;

    if (state.inspected?.kind === 'playlist' && rawUrl === state.inspected.url) {
      const selected = state.inspected.entries.filter((entry) =>
        state.selectedPlaylistIds.has(entry.id)
      );
      if (selected.length === 0) {
        elements.downloadBtn.disabled = false;
        showNotice('Select at least one playlist item to download.', true);
        return;
      }
      result = await window.omen.startPlaylistDownload({
        entries: selected,
        options: buildRequestOptions(rawUrl),
      });
    } else {
      const title = state.inspected?.title && rawUrl === state.inspected.url
        ? state.inspected.title
        : rawUrl;
      result = await window.omen.startDownload({
        ...buildRequestOptions(rawUrl),
        title,
        channel: state.inspected?.channel || '',
        thumbnail: state.inspected?.thumbnail || null,
      });
    }

    elements.downloadBtn.disabled = false;
    if (!result.ok) {
      showNotice(result.error, true, true);
      return;
    }
    onJobStarted();
  }

  function init() {
    elements.form.addEventListener('submit', handleInspect);
    elements.downloadBtn.addEventListener('click', handleDownload);
    elements.copyErrorBtn.addEventListener('click', onShowErrorLog);

    elements.pickFolderBtn.addEventListener('click', async () => {
      const result = await window.omen.pickFolder(state.outputFolder || getSettings().downloadFolder);
      if (result.ok && result.data) {
        state.outputFolder = result.data;
        updateFolderLabel();
      }
    });

    document.querySelector('[aria-label="Download type"]').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-type]');
      if (button) setType(button.getAttribute('data-type'));
    });

    elements.qualityButtons.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-quality]');
      if (!button || button.disabled) return;
      state.quality = button.getAttribute('data-quality');
      setActiveOptionButton(elements.qualityButtons, 'data-quality', state.quality);
    });

    elements.videoFormatButtons.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-format]');
      if (!button) return;
      state.format = button.getAttribute('data-format');
      setActiveOptionButton(elements.videoFormatButtons, 'data-format', state.format);
      updateCompatibilityHint();
    });

    elements.audioFormatButtons.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-audio-format]');
      if (!button) return;
      state.audioFormat = button.getAttribute('data-audio-format');
      setActiveOptionButton(elements.audioFormatButtons, 'data-audio-format', state.audioFormat);
    });

    elements.subFormatButtons.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-sub-format]');
      if (!button) return;
      state.subtitleFormat = button.getAttribute('data-sub-format');
      setActiveOptionButton(elements.subFormatButtons, 'data-sub-format', state.subtitleFormat);
    });

    elements.codecSelect.addEventListener('change', updateCompatibilityHint);
    elements.includeSubsCheckbox.addEventListener('change', updateCompatibilityHint);

    elements.advancedToggle.addEventListener('click', () => {
      const expanded = elements.advancedToggle.getAttribute('aria-expanded') === 'true';
      elements.advancedToggle.setAttribute('aria-expanded', String(!expanded));
      elements.advancedPanel.hidden = expanded;
    });

    elements.playlistAll.addEventListener('click', () => {
      if (!state.inspected?.entries) return;
      state.selectedPlaylistIds = new Set(state.inspected.entries.map((e) => e.id));
      for (const box of elements.playlistItems.querySelectorAll('input[type="checkbox"]')) {
        box.checked = true;
      }
      updatePlaylistSummary(state.inspected.entries.length);
    });

    elements.playlistNone.addEventListener('click', () => {
      if (!state.inspected?.entries) return;
      state.selectedPlaylistIds.clear();
      for (const box of elements.playlistItems.querySelectorAll('input[type="checkbox"]')) {
        box.checked = false;
      }
      updatePlaylistSummary(state.inspected.entries.length);
    });

    syncSettingsDefaults();
  }

  return { init, syncSettingsDefaults, updateFolderLabel };
}
