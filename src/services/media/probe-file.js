// Uses FFprobe to check finished media files and read container, codec, and duration metadata.

import { spawn } from 'node:child_process';

export function probeMediaFile(ffprobePath, filePath) {
  return new Promise((resolve, reject) => {
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '--',
      filePath,
    ];

    const child = spawn(ffprobePath, args, { shell: false, windowsHide: true });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `ffprobe exited with code ${code}`));
        return;
      }

      try {
        const data = JSON.parse(stdout);
        const videoStream = (data.streams || []).find((s) => s.codec_type === 'video');
        const audioStream = (data.streams || []).find((s) => s.codec_type === 'audio');
        resolve({
          formatName: data.format?.format_name || '',
          duration: Number(data.format?.duration) || null,
          sizeBytes: Number(data.format?.size) || null,
          videoCodec: videoStream?.codec_name || null,
          width: videoStream?.width || null,
          height: videoStream?.height || null,
          audioCodec: audioStream?.codec_name || null,
        });
      } catch (error) {
        reject(new Error(`Could not parse FFprobe output: ${error.message}`));
      }
    });
  });
}
