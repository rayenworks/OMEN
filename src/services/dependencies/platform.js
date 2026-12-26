// Detects the current operating system and CPU architecture for tool downloads.

export function detectPlatform(
  nodePlatform = process.platform,
  nodeArch = process.arch
) {
  const supportedPlatforms = new Set(['win32', 'linux', 'darwin']);
  const supportedArchs = new Set(['x64', 'arm64']);

  if (!supportedPlatforms.has(nodePlatform)) {
    return {
      supported: false,
      os: nodePlatform,
      arch: nodeArch,
      key: `${nodePlatform}-${nodeArch}`,
      reason: `Operating system "${nodePlatform}" is not supported. OMEN supports Windows 10/11, Linux, and macOS.`,
    };
  }

  if (!supportedArchs.has(nodeArch)) {
    return {
      supported: false,
      os: nodePlatform,
      arch: nodeArch,
      key: `${nodePlatform}-${nodeArch}`,
      reason: `CPU architecture "${nodeArch}" is not supported. OMEN requires 64-bit x64 or arm64.`,
    };
  }

  return {
    supported: true,
    os: nodePlatform,
    arch: nodeArch,
    key: `${nodePlatform}-${nodeArch}`,
    exeSuffix: nodePlatform === 'win32' ? '.exe' : '',
  };
}

export function getToolBinaryNames(platformInfo) {
  const suffix = platformInfo.exeSuffix || '';
  return {
    ytdlp: `yt-dlp${suffix}`,
    ffmpeg: `ffmpeg${suffix}`,
    ffprobe: `ffprobe${suffix}`,
    deno: `deno${suffix}`,
  };
}
