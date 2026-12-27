// Detects, downloads, verifies (SHA-256), unpacks, and updates yt-dlp, FFmpeg, FFprobe, and Deno.
// Installs into userData/tools without administrator rights and skips already-working tools.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { detectPlatform, getToolBinaryNames } from './platform.js';
import {
  TOOL_METADATA,
  TOOL_ORDER,
  getToolDisplayInfo,
  getToolSources,
  getTotalApproxSizeMb,
} from './sources.js';

export function parseSha256Sums(text, targetFileName) {
  if (typeof text !== 'string' || !text.trim()) {
    return null;
  }

  const normalized = text.replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);

  // 1. Check standard GNU sha256sum format and single-hash files.
  const nonEmptyLines = lines.map((line) => line.trim()).filter(Boolean);
  for (const line of nonEmptyLines) {
    if (/^[a-fA-F0-9]{64}$/.test(line) && nonEmptyLines.length === 1) {
      return line.toLowerCase();
    }

    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;

    const hash = match[1].toLowerCase();
    const fileName = match[2].trim();
    if (!targetFileName || matchesFileName(fileName, targetFileName)) {
      return hash;
    }
  }

  // 2. Check Windows PowerShell Get-FileHash output ("Algorithm :", "Hash :", "Path :").
  return parsePowerShellFileHash(lines, targetFileName);
}

function parsePowerShellFileHash(lines, targetFileName) {
  let algorithm = null;
  let hash = null;
  let filePath = null;

  const checkBlock = () => {
    if (!hash) return null;
    if (algorithm && algorithm.toUpperCase() !== 'SHA256') {
      return null;
    }
    if (targetFileName && (!filePath || !matchesFileName(filePath, targetFileName))) {
      return null;
    }
    return hash.toLowerCase();
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      const matched = checkBlock();
      if (matched) return matched;
      algorithm = null;
      hash = null;
      filePath = null;
      continue;
    }

    const field = line.match(/^(Algorithm|Hash|Path)\s*:\s*(.+)$/i);
    if (!field) continue;

    const key = field[1].toLowerCase();
    const value = field[2].trim();

    if (key === 'algorithm') {
      algorithm = value;
    } else if (key === 'hash' && /^[a-fA-F0-9]{64}$/.test(value)) {
      hash = value;
    } else if (key === 'path') {
      filePath = value;
    }
  }

  return checkBlock();
}

function matchesFileName(entryPath, targetFileName) {
  const normalizedEntry = entryPath.replace(/\\/g, '/').trim();
  const normalizedTarget = targetFileName.replace(/\\/g, '/').trim();
  const entryBase = normalizedEntry.split('/').pop();
  const targetBase = normalizedTarget.split('/').pop();
  return entryBase === targetBase || entryBase.toLowerCase() === targetBase.toLowerCase();
}

export function createDependencyManager(userDataDir, overrides = {}) {
  const toolsDir = path.join(userDataDir, 'tools');
  const tempRoot = path.join(userDataDir, 'tools-tmp');
  const platformInfo = overrides.platformInfo || detectPlatform();
  const binaryNames = getToolBinaryNames(platformInfo);
  const fetchFn = overrides.fetchImpl || globalThis.fetch;
  const extractFn = overrides.extractArchiveImpl || extractArchive;
  const checkVersionFn = overrides.checkVersionImpl || checkBinaryVersion;

  function getPaths() {
    return {
      toolsDir,
      ytdlp: path.join(toolsDir, binaryNames.ytdlp),
      ffmpeg: path.join(toolsDir, binaryNames.ffmpeg),
      ffprobe: path.join(toolsDir, binaryNames.ffprobe),
      deno: path.join(toolsDir, binaryNames.deno),
    };
  }

  function versionArgsFor(id) {
    return id === 'ytdlp' || id === 'deno' ? ['--version'] : ['-version'];
  }

  async function getStatus() {
    const paths = getPaths();
    const sources = getToolSources(platformInfo.key);
    const items = [];

    for (const id of TOOL_ORDER) {
      const binaryPath = paths[id];
      const version = await checkVersionFn(binaryPath, versionArgsFor(id));
      const info = getToolDisplayInfo(id, platformInfo.key);
      items.push({
        id,
        label: info.label,
        sourceLabel: info.sourceLabel,
        license: info.license,
        sizeLabel: info.sizeLabel,
        approxSizeMb: info.approxSizeMb,
        installed: Boolean(version),
        version: version || null,
        path: binaryPath,
      });
    }

    return {
      platform: platformInfo,
      toolsDir,
      allInstalled: items.every((item) => item.installed),
      totalApproxSizeMb: getTotalApproxSizeMb(platformInfo.key),
      metadata: TOOL_METADATA,
      sourcesAvailable: Boolean(sources),
      items,
    };
  }

  async function installAll(onProgress = () => {}, options = {}) {
    if (!platformInfo.supported) {
      throw new Error(platformInfo.reason);
    }

    const sources = getToolSources(platformInfo.key);
    if (!sources) {
      throw new Error(`No tool sources are configured for ${platformInfo.key}.`);
    }

    const force = Boolean(options.force);
    const signal = options.signal || undefined;
    const requestedIds = normalizeRequestedTools(options.tools);

    const beforeStatus = await getStatus();
    const installedSet = new Set(
      beforeStatus.items.filter((item) => item.installed).map((item) => item.id)
    );

    const toolProgress = new Map();
    for (const id of TOOL_ORDER) {
      toolProgress.set(id, installedSet.has(id) && !force ? 100 : 0);
    }

    const emit = (tool, stage, message, percent, error = null) => {
      if (tool && Number.isFinite(percent)) {
        toolProgress.set(tool, Math.min(100, Math.max(0, percent)));
      }
      const overallPercent = computeOverallPercent(toolProgress);
      onProgress({ tool, stage, message, percent, overallPercent, error });
    };

    const results = {};
    const skippedTools = [];
    const failedTools = [];
    let cancelled = false;

    const plannedSteps = buildInstallSteps(requestedIds, installedSet, force);
    for (const id of requestedIds) {
      if (!force && installedSet.has(id)) {
        results[id] = { status: 'skipped' };
        skippedTools.push(id);
        emit(id, 'done', `${TOOL_METADATA[id].label} already installed.`, 100);
      }
    }

    if (plannedSteps.length === 0) {
      return { ...(await getStatus()), results, skippedTools, failedTools, cancelled };
    }

    await fs.mkdir(toolsDir, { recursive: true });
    await fs.mkdir(tempRoot, { recursive: true });
    const jobDir = path.join(tempRoot, `install-${Date.now()}-${process.pid}`);
    await fs.mkdir(jobDir, { recursive: true });

    try {
      for (const step of plannedSteps) {
        if (signal?.aborted) {
          cancelled = true;
          break;
        }
        await runInstallStep({
          step,
          sources,
          jobDir,
          signal,
          emit,
          results,
          failedTools,
        });
        if (signal?.aborted) {
          cancelled = true;
          break;
        }
      }
    } finally {
      await fs.rm(jobDir, { recursive: true, force: true });
    }

    const finalStatus = await getStatus();
    return { ...finalStatus, results, skippedTools, failedTools, cancelled };
  }

  async function runInstallStep({ step, sources, jobDir, signal, emit, results, failedTools }) {
    const spec = sources[step.sourceKey];
    if (!spec) return;

    try {
      if (step.sourceKey === 'ffmpeg' && spec.archiveType === 'zip-split') {
        await installSplitFfmpeg(step.targets, spec, jobDir, signal, emit, results, failedTools);
        return;
      }

      const label = step.targets.map((id) => TOOL_METADATA[id].label).join(' & ');
      for (const id of step.targets) {
        emit(id, 'downloading', `Downloading ${label}...`, 0);
      }

      const fileName = spec.archiveType === 'none' ? binaryNames[step.sourceKey] : spec.checksumFileName;
      const downloadPath = path.join(jobDir, fileName);

      await downloadFileWithProgress(fetchFn, spec.url, downloadPath, signal, (percent) => {
        for (const id of step.targets) {
          emit(id, 'downloading', `Downloading ${label}...`, percent);
        }
      });

      for (const id of step.targets) {
        emit(id, 'verifying', `Verifying ${label} checksum...`, 92);
      }
      await verifyDownloadChecksum(fetchFn, downloadPath, spec.checksumUrl, spec.checksumFileName, signal);

      for (const id of step.targets) {
        emit(id, 'installing', `Unpacking and checking ${TOOL_METADATA[id].label}...`, 96);
      }

      if (spec.archiveType === 'none') {
        const targetPath = path.join(toolsDir, binaryNames[step.sourceKey]);
        await checkThenInstall(downloadPath, targetPath, step.sourceKey);
        results[step.sourceKey] = { status: 'installed' };
        emit(step.sourceKey, 'done', `${TOOL_METADATA[step.sourceKey].label} ready.`, 100);
        return;
      }

      const extractDir = path.join(jobDir, `extract-${step.sourceKey}`);
      await extractFn(downloadPath, extractDir, spec.archiveType, signal);

      for (const binId of step.targets) {
        await installExtractedBinary(extractDir, binId);
        results[binId] = { status: 'installed' };
        emit(binId, 'done', `${TOOL_METADATA[binId].label} ready.`, 100);
      }
    } catch (error) {
      if (isAbortError(error, signal)) {
        for (const id of step.targets) {
          if (!results[id]) {
            results[id] = { status: 'cancelled', error: 'Cancelled.' };
            emit(id, 'cancelled', `${TOOL_METADATA[id].label} cancelled.`, undefined, 'Cancelled.');
          }
        }
        return;
      }

      const message = error?.message || 'Installation failed.';
      for (const id of step.targets) {
        if (!results[id]) {
          results[id] = { status: 'failed', error: message };
          failedTools.push(id);
          emit(id, 'failed', message, 0, message);
        }
      }
    }
  }

  async function installSplitFfmpeg(targets, spec, jobDir, signal, emit, results, failedTools) {
    const pairs = {
      ffmpeg: { id: 'ffmpeg', url: spec.url, checksumUrl: spec.checksumUrl, zipName: 'ffmpeg.zip' },
      ffprobe: { id: 'ffprobe', url: spec.ffprobeUrl, checksumUrl: spec.ffprobeChecksumUrl, zipName: 'ffprobe.zip' },
    };

    for (const id of targets) {
      const pair = pairs[id];
      if (!pair) continue;
      if (signal?.aborted) break;

      try {
        emit(id, 'downloading', `Downloading ${TOOL_METADATA[id].label}...`, 0);
        const zipPath = path.join(jobDir, pair.zipName);
        await downloadFileWithProgress(fetchFn, pair.url, zipPath, signal, (percent) => {
          emit(id, 'downloading', `Downloading ${TOOL_METADATA[id].label}...`, percent);
        });

        emit(id, 'verifying', `Verifying ${TOOL_METADATA[id].label} checksum...`, 92);
        await verifyDownloadChecksum(fetchFn, zipPath, pair.checksumUrl, pair.zipName, signal);

        emit(id, 'installing', `Unpacking and checking ${TOOL_METADATA[id].label}...`, 96);
        const extractDir = path.join(jobDir, `extract-${id}`);
        await extractFn(zipPath, extractDir, 'zip', signal);
        await installExtractedBinary(extractDir, id);

        results[id] = { status: 'installed' };
        emit(id, 'done', `${TOOL_METADATA[id].label} ready.`, 100);
      } catch (error) {
        if (isAbortError(error, signal)) {
          results[id] = { status: 'cancelled', error: 'Cancelled.' };
          emit(id, 'cancelled', `${TOOL_METADATA[id].label} cancelled.`, undefined, 'Cancelled.');
          return;
        }
        const message = error?.message || `Could not install ${TOOL_METADATA[id].label}.`;
        results[id] = { status: 'failed', error: message };
        failedTools.push(id);
        emit(id, 'failed', message, 0, message);
      }
    }
  }

    async function installExtractedBinary(extractDir, binId) {
    const found = await findFileRecursive(extractDir, binaryNames[binId]);
    if (!found) {
      throw new Error(`Could not find ${binaryNames[binId]} inside the downloaded archive.`);
    }
    const targetPath = path.join(toolsDir, binaryNames[binId]);
    await checkThenInstall(found, targetPath, binId);
  }

  async function checkThenInstall(sourcePath, targetPath, toolId) {
    if (process.platform !== 'win32') await fs.chmod(sourcePath, 0o755);
    await ensureVersionWorks(checkVersionFn, sourcePath, versionArgsFor(toolId), toolId);
    await installExecutable(sourcePath, targetPath);
  }

  return { toolsDir, platformInfo, getPaths, getStatus, installAll };

}
  async function checkThenInstall(sourcePath, targetPath, toolId) {
    if (process.platform !== 'win32') await fs.chmod(sourcePath, 0o755);
    await ensureVersionWorks(checkVersionFn, sourcePath, versionArgsFor(toolId), toolId);
    await installExecutable(sourcePath, targetPath);
  }
function normalizeRequestedTools(rawTools) {
  if (!Array.isArray(rawTools) || rawTools.length === 0) {
    return [...TOOL_ORDER];
  }
  const unique = [];
  for (const id of rawTools) {
    if (TOOL_ORDER.includes(id) && !unique.includes(id)) {
      unique.push(id);
    }
  }
  return unique.length > 0 ? unique : [...TOOL_ORDER];
}

function buildInstallSteps(requestedIds, installedSet, force) {
  const needed = requestedIds.filter((id) => force || !installedSet.has(id));
  const steps = [];
  const mediaTargets = needed.filter((id) => id === 'ffmpeg' || id === 'ffprobe');

  if (needed.includes('ytdlp')) {
    steps.push({ sourceKey: 'ytdlp', targets: ['ytdlp'] });
  }
  if (mediaTargets.length > 0) {
    steps.push({ sourceKey: 'ffmpeg', targets: mediaTargets });
  }
  if (needed.includes('deno')) {
    steps.push({ sourceKey: 'deno', targets: ['deno'] });
  }
  return steps;
}

function computeOverallPercent(progressMap) {
  let sum = 0;
  for (const id of TOOL_ORDER) {
    sum += progressMap.get(id) || 0;
  }
  return Math.round(sum / TOOL_ORDER.length);
}

function isAbortError(error, signal) {
  return Boolean(signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR');
}

async function downloadFileWithProgress(fetchFn, url, destPath, signal, onPercent) {
  if (!url.startsWith('https://')) {
    throw new Error(`Refusing insecure download URL: ${url}`);
  }

  const response = await fetchFn(url, { redirect: 'follow', signal });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status} ${response.statusText || ''}).`.trim());
  }

  const totalBytes = Number(response.headers.get('content-length')) || 0;
  let receivedBytes = 0;
  const nodeStream = Readable.fromWeb(response.body);

  nodeStream.on('data', (chunk) => {
    receivedBytes += chunk.length;
    if (totalBytes > 0) {
      onPercent(Math.min(90, Math.round((receivedBytes / totalBytes) * 90)));
    }
  });

  const writer = createWriteStream(destPath);
  if (signal) {
    await pipeline(nodeStream, writer, { signal });
  } else {
    await pipeline(nodeStream, writer);
  }
}

async function verifyDownloadChecksum(fetchFn, filePath, checksumUrl, fileName, signal) {
    if (!checksumUrl) {
    throw new Error(`No checksum address for ${fileName}. Install stopped.`);
  }
  if (!checksumUrl.startsWith('https://')) {
    throw new Error(`Refusing insecure checksum URL: ${checksumUrl}`);
  }

  const response = await fetchFn(checksumUrl, { redirect: 'follow', signal });
  if (!response.ok) {
    throw new Error(`Could not fetch SHA-256 checksum for ${fileName} (${response.status}).`);
  }

  const expected = parseSha256Sums(await response.text(), fileName);
  if (!expected) {
    throw new Error(`Checksum entry for ${fileName} was not found.`);
  }

  const fileBytes = await fs.readFile(filePath);
  const actual = crypto.createHash('sha256').update(fileBytes).digest('hex');
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${fileName}. Download may be corrupted or tampered with.`);
  }
}

async function extractArchive(archivePath, outputDir, archiveType, signal) {
  await fs.mkdir(outputDir, { recursive: true });
  const args = archiveType === 'tar.xz'
    ? ['-xJf', archivePath, '-C', outputDir]
    : ['-xf', archivePath, '-C', outputDir];

    if (process.platform === 'linux' && archiveType === 'zip') {
    await runSimpleCommand('unzip', ['-o', archivePath, '-d', outputDir], signal);
    return;
  }

  await runSimpleCommand('tar', args, signal);
}

async function installExecutable(sourcePath, targetPath) {
  const stagedPath = `${targetPath}.new`;
  await fs.copyFile(sourcePath, stagedPath);
  if (process.platform !== 'win32') {
    await fs.chmod(stagedPath, 0o755);
  }
  try {
    await fs.rename(stagedPath, targetPath);
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EEXIST') {
      await fs.rm(targetPath, { force: true });
      await fs.rename(stagedPath, targetPath);
      return;
    }
    throw error;
  }
}

async function findFileRecursive(rootDir, targetFileName) {
  const entries = await fs.readdir(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      const nested = await findFileRecursive(fullPath, targetFileName);
      if (nested) return nested;
    } else if (entry.name.toLowerCase() === targetFileName.toLowerCase()) {
      return fullPath;
    }
  }
  return null;
}

async function ensureVersionWorks(checkVersionFn, binaryPath, args, toolId) {
  const version = await checkVersionFn(binaryPath, args);
  if (!version) {
    throw new Error(`${TOOL_METADATA[toolId]?.label || toolId} was installed, but its version check failed.`);
  }
}

async function checkBinaryVersion(binaryPath, args) {
  try {
    await fs.access(binaryPath);
    const output = await runSimpleCommand(binaryPath, args);
    const firstLine = output.split(/\r?\n/).find((line) => line.trim());
    return firstLine ? firstLine.trim() : null;
  } catch {
    return null;
  }
}

function runSimpleCommand(command, args, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Cancelled.');
      abortErr.name = 'AbortError';
      reject(abortErr);
      return;
    }

    const child = spawn(command, args, { shell: false, windowsHide: true });
    let stdout = '';
    let stderr = '';

    const onAbort = () => {
      try {
        child.kill();
      } catch {
        // Process already exited.
      }
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', (err) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(err);
    });
    child.on('close', (code) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        const abortErr = new Error('Cancelled.');
        abortErr.name = 'AbortError';
        reject(abortErr);
        return;
      }
      if (code === 0) {
        resolve(stdout || stderr);
      } else {
        reject(new Error(`${command} exited with code ${code}: ${stderr || stdout}`));
      }
    });
  });
}
