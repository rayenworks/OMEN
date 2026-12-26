// Central list of official download URLs, archive formats, and license notes for OMEN tools.
// Every remote binary is fetched over HTTPS and verified against a SHA-256 checksum when provided.

export const TOOL_METADATA = Object.freeze({
  ytdlp: {
    id: 'ytdlp',
    label: 'yt-dlp',
    purpose: 'Inspects links and downloads video, audio, and subtitles.',
    sourceLabel: 'GitHub Releases (yt-dlp/yt-dlp)',
    license: 'Unlicense',
    minNote: 'Official standalone binary includes EJS solver scripts.',
  },
  ffmpeg: {
    id: 'ffmpeg',
    label: 'FFmpeg & FFprobe',
    purpose: 'Merges video/audio streams, converts audio, embeds subtitles, and verifies files.',
    sourceLabel: 'BtbN/FFmpeg-Builds (Win/Linux) & ffmpeg.martin-riedl.de (macOS)',
    license: 'GPL-3.0-or-later',
    minNote: 'Includes libx264, libx265, VP9, AV1, and Opus support.',
  },
  deno: {
    id: 'deno',
    label: 'Deno',
    purpose: 'External JavaScript runtime required by yt-dlp for full YouTube support (>= 2.3.0).',
    sourceLabel: 'GitHub Releases (denoland/deno)',
    license: 'MIT',
    minNote: 'Uses the full "deno" binary (not denort).',
  },
});

export function getToolSources(platformKey) {
  const sources = {
    'win32-x64': {
      ytdlp: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe',
        checksumUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS',
        checksumFileName: 'yt-dlp.exe',
        archiveType: 'none',
        approxSizeMb: 18,
      },
      ffmpeg: {
        url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
        checksumUrl: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/checksums.sha256',
        checksumFileName: 'ffmpeg-master-latest-win64-gpl.zip',
        archiveType: 'zip',
        approxSizeMb: 135,
      },
      deno: {
        url: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip',
        checksumUrl: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip.sha256sum',
        checksumFileName: 'deno-x86_64-pc-windows-msvc.zip',
        archiveType: 'zip',
        approxSizeMb: 40,
      },
    },
    'win32-arm64': {
      ytdlp: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_arm64.exe',
        checksumUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS',
        checksumFileName: 'yt-dlp_arm64.exe',
        archiveType: 'none',
        approxSizeMb: 18,
      },
      ffmpeg: {
        url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-winarm64-gpl.zip',
        checksumUrl: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/checksums.sha256',
        checksumFileName: 'ffmpeg-master-latest-winarm64-gpl.zip',
        archiveType: 'zip',
        approxSizeMb: 125,
      },
      deno: {
        url: 'https://github.com/denoland/deno/releases/latest/download/deno-aarch64-pc-windows-msvc.zip',
        checksumUrl: 'https://github.com/denoland/deno/releases/latest/download/deno-aarch64-pc-windows-msvc.zip.sha256sum',
        checksumFileName: 'deno-aarch64-pc-windows-msvc.zip',
        archiveType: 'zip',
        approxSizeMb: 38,
      },
    },
    'linux-x64': {
      ytdlp: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux',
        checksumUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS',
        checksumFileName: 'yt-dlp_linux',
        archiveType: 'none',
        approxSizeMb: 30,
      },
      ffmpeg: {
        url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz',
        checksumUrl: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/checksums.sha256',
        checksumFileName: 'ffmpeg-master-latest-linux64-gpl.tar.xz',
        archiveType: 'tar.xz',
        approxSizeMb: 110,
      },
      deno: {
        url: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip',
        checksumUrl: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip.sha256sum',
        checksumFileName: 'deno-x86_64-unknown-linux-gnu.zip',
        archiveType: 'zip',
        approxSizeMb: 42,
      },
    },
    'linux-arm64': {
      ytdlp: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64',
        checksumUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS',
        checksumFileName: 'yt-dlp_linux_aarch64',
        archiveType: 'none',
        approxSizeMb: 30,
      },
      ffmpeg: {
        url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linuxarm64-gpl.tar.xz',
        checksumUrl: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/checksums.sha256',
        checksumFileName: 'ffmpeg-master-latest-linuxarm64-gpl.tar.xz',
        archiveType: 'tar.xz',
        approxSizeMb: 105,
      },
      deno: {
        url: 'https://github.com/denoland/deno/releases/latest/download/deno-aarch64-unknown-linux-gnu.zip',
        checksumUrl: 'https://github.com/denoland/deno/releases/latest/download/deno-aarch64-unknown-linux-gnu.zip.sha256sum',
        checksumFileName: 'deno-aarch64-unknown-linux-gnu.zip',
        archiveType: 'zip',
        approxSizeMb: 40,
      },
    },
    'darwin-x64': {
      ytdlp: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos',
        checksumUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS',
        checksumFileName: 'yt-dlp_macos',
        archiveType: 'none',
        approxSizeMb: 34,
      },
      ffmpeg: {
        url: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffmpeg.zip',
        ffprobeUrl: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffprobe.zip',
        checksumUrl: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffmpeg.zip.sha256',
        ffprobeChecksumUrl: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffprobe.zip.sha256',
        checksumFileName: 'ffmpeg.zip',
        archiveType: 'zip-split',
        approxSizeMb: 60,
      },
      deno: {
        url: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-apple-darwin.zip',
        checksumUrl: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-apple-darwin.zip.sha256sum',
        checksumFileName: 'deno-x86_64-apple-darwin.zip',
        archiveType: 'zip',
        approxSizeMb: 40,
      },
    },
    'darwin-arm64': {
      ytdlp: {
        url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos',
        checksumUrl: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS',
        checksumFileName: 'yt-dlp_macos',
        archiveType: 'none',
        approxSizeMb: 34,
      },
      ffmpeg: {
        url: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffmpeg.zip',
        ffprobeUrl: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffprobe.zip',
        checksumUrl: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffmpeg.zip.sha256',
        ffprobeChecksumUrl: 'https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffprobe.zip.sha256',
        checksumFileName: 'ffmpeg.zip',
        archiveType: 'zip-split',
        approxSizeMb: 55,
      },
      deno: {
        url: 'https://github.com/denoland/deno/releases/latest/download/deno-aarch64-apple-darwin.zip',
        checksumUrl: 'https://github.com/denoland/deno/releases/latest/download/deno-aarch64-apple-darwin.zip.sha256sum',
        checksumFileName: 'deno-aarch64-apple-darwin.zip',
        archiveType: 'zip',
        approxSizeMb: 38,
      },
    },
  };

  return sources[platformKey] || null;
}

export function getTotalApproxSizeMb(platformKey) {
  const platformSources = getToolSources(platformKey);
  if (!platformSources) {
    return 0;
  }
  return (
    platformSources.ytdlp.approxSizeMb +
    platformSources.ffmpeg.approxSizeMb +
    platformSources.deno.approxSizeMb
  );
}
