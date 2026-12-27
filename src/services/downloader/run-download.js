// Starts and cancels a single yt-dlp download process, stopping the whole process tree on cancel.

import { spawn } from 'node:child_process';
import { formatFriendlyError } from '../../shared/constants.js';
import { buildDownloadArguments, getToolDirFromBinary } from './build-arguments.js';
import {
  classifyYtDlpError,
  createLineBuffer,
  parseProgressLine,
} from './parse-progress.js';
import { probeMediaFile } from '../media/probe-file.js';

export function createDownloadRunner(getToolPaths) {
  const activeProcesses = new Map();

  function start(job, onProgress) {
    const toolPaths = getToolPaths();
    if (!toolPaths?.ytdlp) {
      const error = new Error(formatFriendlyError('MISSING_TOOLS'));
      error.code = 'MISSING_TOOLS';
      return Promise.reject(error);
    }

    const args = buildDownloadArguments(job.options, {
      ffmpegDir: getToolDirFromBinary(toolPaths.ffmpeg),
      denoPath: toolPaths.deno,
    });

    return new Promise((resolve, reject) => {
      const child = spawn(toolPaths.ytdlp, args, {
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
      });

      const record = { child, cancelled: false };
      activeProcesses.set(job.id, record);

      let finalFilePath = null;
      let stderrText = '';
      let lastUpdateAt = 0;
      let lastStepLabel = '';

      const emitThrottled = (patch, force = false) => {
        const now = Date.now();
        // Send progress updates at most twice per second (500 ms).
        if (!force && now - lastUpdateAt < 500) return;
        lastUpdateAt = now;
        onProgress(patch);
      };

      const defaultStepForJob = () => {
        if (job.type === 'audio') return 'Audio';
        if (job.type === 'subtitles') return 'Subtitles';
        return 'Video';
      };

      const stdoutBuffer = createLineBuffer((line) => {
        const parsed = parseProgressLine(line);
        if (!parsed) return;

        if (parsed.kind === 'filepath') {
          finalFilePath = parsed.filePath;
          return;
        }
        if (parsed.kind === 'stage') {
          lastStepLabel = parsed.stepLabel || 'Merging';
          emitThrottled({
            status: 'processing',
            stepLabel: lastStepLabel,
            speedText: '',
            etaText: '',
          }, true);
          return;
        }
        if (parsed.kind === 'progress') {
          const stepLabel = parsed.stepLabel || lastStepLabel || defaultStepForJob();
          const stepChanged = stepLabel !== lastStepLabel;
          lastStepLabel = stepLabel;

          if (parsed.status === 'finished') {
            emitThrottled({
              status: 'downloading',
              stepLabel,
              percent: 100,
              downloadedBytes: parsed.downloadedBytes,
              totalBytes: parsed.totalBytes,
              speedText: '',
              etaText: '',
            }, true);
            return;
          }

          emitThrottled({
            status: 'downloading',
            stepLabel,
            percent: parsed.percent,
            downloadedBytes: parsed.downloadedBytes,
            totalBytes: parsed.totalBytes,
            speedText: parsed.speedText,
            etaText: parsed.etaText,
          }, stepChanged);
        }
      });

      const stderrBuffer = createLineBuffer((line) => {
        stderrText += `${line}\n`;
        const parsed = parseProgressLine(line);
        if (parsed && parsed.kind === 'stage') {
          lastStepLabel = parsed.stepLabel || 'Merging';
          emitThrottled({
            status: 'processing',
            stepLabel: lastStepLabel,
            speedText: '',
            etaText: '',
          }, true);
        }
      });

      child.stdout.on('data', (chunk) => stdoutBuffer.push(chunk));
      child.stderr.on('data', (chunk) => stderrBuffer.push(chunk));

      child.on('error', (error) => {
        activeProcesses.delete(job.id);
        const wrapped = new Error(formatFriendlyError('MISSING_TOOLS'));
        wrapped.technical = error.stack || error.message;
        reject(wrapped);
      });

      child.on('close', async (code) => {
        stdoutBuffer.flush();
        stderrBuffer.flush();
        activeProcesses.delete(job.id);

        if (record.cancelled) {
          reject(new Error(formatFriendlyError('CANCELLED')));
          return;
        }

        if (code === 0) {
          let probe = null;
          if (finalFilePath && toolPaths.ffprobe) {
            probe = await probeMediaFile(toolPaths.ffprobe, finalFilePath).catch(() => null);
          }
          resolve({ filePath: finalFilePath, probe });
          return;
        }

        const errorCode = classifyYtDlpError(stderrText);
        const wrapped = new Error(formatFriendlyError(errorCode));
        wrapped.code = errorCode;
        wrapped.technical = stderrText.trim() || `yt-dlp exited with code ${code}`;
        reject(wrapped);
      });
    });
  }

  function cancel(jobId) {
    const record = activeProcesses.get(jobId);
    if (!record) return;
    record.cancelled = true;
    killProcessTree(record.child);
  }

  function stopAll() {
    for (const [jobId, record] of activeProcesses.entries()) {
      record.cancelled = true;
      killProcessTree(record.child);
      activeProcesses.delete(jobId);
    }
  }

  function getActiveCount() {
    return activeProcesses.size;
  }

  return { start, cancel, stopAll, getActiveCount };
}

function killProcessTree(child) {
  if (!child || !child.pid) return;

  if (process.platform === 'win32') {
    // Windows does not deliver POSIX signals to child trees; taskkill /T stops yt-dlp and FFmpeg.
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      shell: false,
      windowsHide: true,
    });
    return;
  }

  try {
    // Negative PID kills the detached process group on Linux and macOS.
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // Process already exited.
    }
  }
}
