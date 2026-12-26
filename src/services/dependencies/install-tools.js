// Detects, downloads, verifies (SHA-256), unpacks, and updates yt-dlp, FFmpeg, FFprobe, and Deno.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { detectPlatform, getToolBinaryNames } from './platform.js';
import { TOOL_METADATA, getToolSources, getTotalApproxSizeMb } from './sources.js';

export function parseSha256Sums(text, targetFileName) {
  if (typeof text !== 'string' || !text.trim()) {
    return null;
  }

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Single-hash files (like .sha256sum containing only the digest)
    if (/^[a-fA-F0-9]{64}$/.test(line)) {
      return line.toLowerCase();
    }

    // Standard "HASH  filename" or "HASH *filename" format
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;

    const hash = match[1].toLowerCase();
    const fileName = match[2].trim();
    if (!targetFileName || fileName === targetFileName || fileName.endsWith(`/${targetFileName}`)) {
      return hash;
    }
  }

  return null;
}

export function createDependencyManager(userDataDir) {
  const toolsDir = path.join(userDataDir, 'tools');
  const tempRoot = path.join(userDataDir, 'tools-tmp');
  const platformInfo = detectPlatform();
  const binaryNames = getToolBinaryNames(platformInfo);

  function getPaths() {
    return {
      toolsDir,
      ytdlp: path.join(toolsDir, binaryNames.ytdlp),
      ffmpeg: path.join(toolsDir, binaryNames.ffmpeg),
      ffprobe: path.join(toolsDir, binaryNames.ffprobe),
      deno: path.join(toolsDir, binaryNames.deno),
    };
  }

  async function getStatus() {
    const paths = getPaths();
    const sources = getToolSources(platformInfo.key);
    const items = [];

    for (const [id, binaryPath] of Object.entries({
      ytdlp: paths.ytdlp,
      ffmpeg: paths.ffmpeg,
      ffprobe: paths.ffprobe,
      deno: paths.deno,
    })) {
      const version = await checkBinaryVersion(binaryPath, id === 'ytdlp' ? ['--version'] : ['-version']);
      if (id === 'deno' && !version) {
        const denoVer = await checkBinaryVersion(binaryPath, ['--version']);
        items.push({ id, installed: Boolean(denoVer), version: denoVer || null, path: binaryPath });
        continue;
      }
      items.push({ id, installed: Boolean(version), version: version || null, path: binaryPath });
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

    const selectedIds = Array.isArray(options.tools) && options.tools.length > 0
      ? options.tools
      : ['ytdlp', 'ffmpeg', 'deno'];

    await fs.mkdir(toolsDir, { recursive: true });
    await fs.mkdir(tempRoot, { recursive: true });

    const jobDir = path.join(tempRoot, `install-${Date.now()}`);
    await fs.mkdir(jobDir, { recursive: true });

    try {
      for (const toolId of selectedIds) {
        const spec = sources[toolId];
        if (!spec) continue;
        await installSingleTool(toolId, spec, jobDir, onProgress);
      }
    } finally {
      await fs.rm(jobDir, { recursive: true, force: true });
    }

    return getStatus();
  }

  async function installSingleTool(toolId, spec, jobDir, onProgress) {
    onProgress({ tool: toolId, stage: 'downloading', message: `Downloading ${toolId}...`, percent: 0 });

    if (spec.archiveType === 'zip-split') {
      await installSplitBinary(spec, jobDir, onProgress);
      return;
    }

    const fileName = spec.archiveType === 'none' ? binaryNames[toolId] : spec.checksumFileName;
    const downloadPath = path.join(jobDir, fileName);

    await downloadFileWithProgress(spec.url, downloadPath, (percent) => {
      onProgress({ tool: toolId, stage: 'downloading', message: `Downloading ${toolId}...`, percent });
    });

    await verifyDownloadChecksum(downloadPath, spec.checksumUrl, spec.checksumFileName, toolId, onProgress);

    onProgress({ tool: toolId, stage: 'installing', message: `Installing ${toolId}...`, percent: 95 });

    if (spec.archiveType === 'none') {
      const targetPath = path.join(toolsDir, binaryNames[toolId]);
      await installExecutable(downloadPath, targetPath);
      await ensureVersionWorks(targetPath, ['--version'], toolId);
      onProgress({ tool: toolId, stage: 'done', message: `${toolId} ready.`, percent: 100 });
      return;
    }

    const extractDir = path.join(jobDir, `extract-${toolId}`);
    await extractArchive(downloadPath, extractDir, spec.archiveType);

    const targets = toolId === 'ffmpeg' ? ['ffmpeg', 'ffprobe'] : ['deno'];
    for (const binId of targets) {
      const found = await findFileRecursive(extractDir, binaryNames[binId]);
      if (!found) {
        throw new Error(`Could not find ${binaryNames[binId]} inside the downloaded archive.`);
      }
      const targetPath = path.join(toolsDir, binaryNames[binId]);
      await installExecutable(found, targetPath);
      const args = binId === 'deno' ? ['--version'] : ['-version'];
      await ensureVersionWorks(targetPath, args, binId);
    }

    onProgress({ tool: toolId, stage: 'done', message: `${toolId} ready.`, percent: 100 });
  }

  async function installSplitBinary(spec, jobDir, onProgress) {
    const pairs = [
      { id: 'ffmpeg', url: spec.url, checksumUrl: spec.checksumUrl, zipName: 'ffmpeg.zip' },
      { id: 'ffprobe', url: spec.ffprobeUrl, checksumUrl: spec.ffprobeChecksumUrl, zipName: 'ffprobe.zip' },
    ];

    for (const pair of pairs) {
      const zipPath = path.join(jobDir, pair.zipName);
      await downloadFileWithProgress(pair.url, zipPath, (percent) => {
        onProgress({ tool: 'ffmpeg', stage: 'downloading', message: `Downloading ${pair.id}...`, percent });
      });
      await verifyDownloadChecksum(zipPath, pair.checksumUrl, pair.zipName, pair.id, onProgress);

      const extractDir = path.join(jobDir, `extract-${pair.id}`);
      await extractArchive(zipPath, extractDir, 'zip');
      const found = await findFileRecursive(extractDir, binaryNames[pair.id]);
      if (!found) {
        throw new Error(`Could not find ${binaryNames[pair.id]} in downloaded archive.`);
      }
      const targetPath = path.join(toolsDir, binaryNames[pair.id]);
      await installExecutable(found, targetPath);
      await ensureVersionWorks(targetPath, ['-version'], pair.id);
    }

    onProgress({ tool: 'ffmpeg', stage: 'done', message: 'FFmpeg & FFprobe ready.', percent: 100 });
  }

  return { toolsDir, platformInfo, getPaths, getStatus, installAll };
}

async function downloadFileWithProgress(url, destPath, onPercent) {
  if (!url.startsWith('https://')) {
    throw new Error(`Refusing insecure download URL: ${url}`);
  }

  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status} ${response.statusText}).`);
  }

  const totalBytes = Number(response.headers.get('content-length')) || 0;
  let receivedBytes = 0;

  const nodeStream = Readable.fromWeb(response.body);
  nodeStream.on('data', (chunk) => {
    receivedBytes += chunk.length;
    if (totalBytes > 0) {
      const percent = Math.min(90, Math.round((receivedBytes / totalBytes) * 90));
      onPercent(percent);
    }
  });

  await pipeline(nodeStream, createWriteStream(destPath));
}

async function verifyDownloadChecksum(filePath, checksumUrl, fileName, toolId, onProgress) {
  if (!checksumUrl) return;
  onProgress({ tool: toolId, stage: 'verifying', message: `Verifying ${toolId} checksum...`, percent: 92 });

  const response = await fetch(checksumUrl, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`Could not fetch SHA-256 checksum for ${toolId} (${response.status}).`);
  }

  const expected = parseSha256Sums(await response.text(), fileName);
  if (!expected) {
    throw new Error(`Checksum entry for ${fileName} was not found.`);
  }

  const fileBytes = await fs.readFile(filePath);
  const actual = crypto.createHash('sha256').update(fileBytes).digest('hex');
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${toolId}. Download may be corrupted or tampered with.`);
  }
}

async function extractArchive(archivePath, outputDir, archiveType) {
  await fs.mkdir(outputDir, { recursive: true });
  const args = archiveType === 'tar.xz'
    ? ['-xJf', archivePath, '-C', outputDir]
    : ['-xf', archivePath, '-C', outputDir];

  await runSimpleCommand('tar', args);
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

async function ensureVersionWorks(binaryPath, args, toolId) {
  const version = await checkBinaryVersion(binaryPath, args);
  if (!version) {
    throw new Error(`${toolId} was installed, but its version check failed.`);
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

function runSimpleCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { shell: false, windowsHide: true });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve(stdout || stderr);
      } else {
        reject(new Error(`${command} exited with code ${code}: ${stderr || stdout}`));
      }
    });
  });
}
