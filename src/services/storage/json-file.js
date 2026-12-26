// Atomic JSON file reading and writing so a crash never leaves a half-written file.

import fs from 'node:fs/promises';
import path from 'node:path';

export async function readJsonFile(filePath, fallbackValue) {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return JSON.parse(content);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return fallbackValue;
    }
    throw new Error(`Could not read ${path.basename(filePath)}: ${error.message}`);
  }
}

export async function writeJsonFileAtomic(filePath, data) {
  const directory = path.dirname(filePath);
  await fs.mkdir(directory, { recursive: true });

  // Write to a sibling temporary file first, then rename over the target file.
  // Renaming within the same directory is atomic on Windows, Linux, and macOS.
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const serialized = JSON.stringify(data, null, 2);

  try {
    await fs.writeFile(tempPath, serialized, 'utf8');
    await replaceFile(tempPath, filePath);
  } catch (error) {
    await safeUnlink(tempPath);
    throw new Error(`Could not save ${path.basename(filePath)}: ${error.message}`);
  }
}

async function replaceFile(sourcePath, targetPath) {
  try {
    await fs.rename(sourcePath, targetPath);
  } catch (error) {
    // On Windows, rename can fail if target is momentarily locked; remove and retry once.
    if (error.code === 'EPERM' || error.code === 'EEXIST') {
      await safeUnlink(targetPath);
      await fs.rename(sourcePath, targetPath);
      return;
    }
    throw error;
  }
}

async function safeUnlink(filePath) {
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore cleanup errors when removing a temporary file that may not exist.
  }
}

export async function appendLogEntry(logPath, entry) {
  const directory = path.dirname(logPath);
  await fs.mkdir(directory, { recursive: true });
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${entry}\n`;
  await fs.appendFile(logPath, line, 'utf8');
}
