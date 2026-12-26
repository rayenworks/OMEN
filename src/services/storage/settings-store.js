// Loads, validates, and saves user settings as a plain JSON file.

import path from 'node:path';
import {
  AUDIO_FORMATS,
  AUDIO_QUALITIES,
  DEFAULT_SETTINGS,
  MAX_CONCURRENCY,
  MIN_CONCURRENCY,
  VIDEO_CONTAINERS,
  VIDEO_QUALITIES,
} from '../../shared/constants.js';
import { readJsonFile, writeJsonFileAtomic } from './json-file.js';

export function sanitizeSettings(rawSettings, fallbackFolder) {
  const input = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const result = { ...DEFAULT_SETTINGS, downloadFolder: fallbackFolder || '' };

  if (typeof input.downloadFolder === 'string' && input.downloadFolder.trim()) {
    result.downloadFolder = input.downloadFolder.trim();
  }

  if (VIDEO_QUALITIES.includes(input.defaultQuality)) {
    result.defaultQuality = input.defaultQuality;
  }

  if (VIDEO_CONTAINERS.includes(input.defaultVideoFormat)) {
    result.defaultVideoFormat = input.defaultVideoFormat;
  }

  if (AUDIO_FORMATS.includes(input.defaultAudioFormat)) {
    result.defaultAudioFormat = input.defaultAudioFormat;
  }

  if (AUDIO_QUALITIES.includes(input.defaultAudioQuality)) {
    result.defaultAudioQuality = input.defaultAudioQuality;
  }

  const parsedConcurrency = Number(input.maxConcurrentDownloads);
  if (Number.isInteger(parsedConcurrency)) {
    result.maxConcurrentDownloads = Math.min(
      MAX_CONCURRENCY,
      Math.max(MIN_CONCURRENCY, parsedConcurrency)
    );
  }

  return result;
}

export function createSettingsStore(userDataDir, defaultDownloadsDir) {
  const filePath = path.join(userDataDir, 'settings.json');
  let cached = null;

  async function load() {
    const raw = await readJsonFile(filePath, {});
    cached = sanitizeSettings(raw, defaultDownloadsDir);
    return { ...cached };
  }

  function get() {
    if (!cached) {
      return sanitizeSettings({}, defaultDownloadsDir);
    }
    return { ...cached };
  }

  async function update(partial) {
    const current = get();
    const merged = sanitizeSettings({ ...current, ...partial }, defaultDownloadsDir);
    await writeJsonFileAtomic(filePath, merged);
    cached = merged;
    return { ...cached };
  }

  return { filePath, load, get, update };
}
