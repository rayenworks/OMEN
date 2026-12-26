# OMEN

OMEN is an open-source desktop media downloader for Windows 10/11, Linux, and macOS. It provides a calm, minimal graphical interface for [yt-dlp](https://github.com/yt-dlp/yt-dlp) with no ads, accounts, subscriptions, tracking, or cloud backend.

> **Responsible use notice:** OMEN does not bypass DRM. You are responsible for ensuring you have the right to download and store any content you access.

## Features

- **Inspect links:** View thumbnail, title, channel, duration, available resolutions, codecs, and subtitles before downloading.
- **Video:** Best, 2160p, 1440p, 1080p, 720p, and 480p in MP4, MKV, or WebM with optional codec selection (H.264, H.265, AV1, VP9) under Advanced.
- **Audio:** Extract MP3, WAV, FLAC, AAC, M4A, or Opus with bitrate selection.
- **Subtitles:** Download manual or automatic captions separately (SRT, VTT, ASS, LRC) or embed them into MP4/MKV video.
- **Playlists:** Inspect playlists fast with `--flat-playlist`, pick individual items, and track each download independently.
- **Download queue:** Configurable concurrency (1–5), live percentage/speed/ETA, cancel (kills full process tree), retry, persistent JSON history, and open file/folder by ID.
- **Managed tools:** Downloads and verifies `yt-dlp`, `FFmpeg`, `FFprobe`, and `Deno` over HTTPS with SHA-256 checksum verification into Electron's `userData` directory.

## Supported Platforms

- **Windows 10/11** (`x64`, `arm64`) — NSIS installer
- **Linux** (`x64`, `arm64`) — AppImage and `.deb`
- **macOS** (`x64`, `arm64` Apple Silicon) — `.dmg`

32-bit platforms are not supported (Electron 45 dropped 32-bit builds).

### Tested vs. Untested

- **Tested locally:** Unit test suite on Windows 11 (`x64`, Node `v24.17.0`), Electron startup and static validation.
- **Not yet tested on real devices:** Live Windows end-to-end tool installation & downloads, Linux, and macOS builds/installers. Do not treat releases as production-ready until tested on each target OS.

## Unsigned App Warnings

Because code-signing certificates cost money, development builds are unsigned:
- **Windows:** SmartScreen may show *"Windows protected your PC"*. Click **More info → Run anyway** only if you trust the build source.
- **macOS:** Gatekeeper may warn that the developer cannot be verified. Right-click the app → **Open** (or use System Settings → Privacy & Security).

## Development

```bash
npm install
npm start
```

Run unit tests (uses built-in `node:test`, no internet required):

```bash
npm test
```

Package locally:

```bash
npm run pack   # unpacked directory
npm run dist   # installer/package for current OS
```

## Troubleshooting

- **Missing tools / YouTube warnings:** Open **Settings → Required tools → Check for updates / Repair**. Make sure Deno >= 2.3.0 is installed.
- **Download errors:** Open **Settings → Technical log → Copy details** to grab full stderr output for debugging or reporting issues.
- **Permission denied / invalid folder:** Pick a writable folder (e.g. your Downloads folder).

## License

OMEN is released under the [MIT License](LICENSE). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for fonts, icons, and runtime tools.
