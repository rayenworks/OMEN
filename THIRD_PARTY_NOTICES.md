# Third-Party Notices

OMEN uses or downloads the following third-party software and assets:

## Bundled Fonts
- **Libre Baskerville** (700) — bundled from `@fontsource/libre-baskerville` (`assets/fonts/LIBRE-BASKERVILLE-LICENSE.txt`). Licensed under the SIL Open Font License 1.1.
- **Inter** (400, 600) — bundled from `@fontsource/inter` (`assets/fonts/INTER-LICENSE.txt`). Licensed under the SIL Open Font License 1.1.

## Bundled Icons
- **Lucide Icons** (`folder.svg`, `x.svg`, `rotate-cw.svg`, `external-link.svg`, `alert-triangle.svg`, `check.svg`, `trash-2.svg`, `copy.svg`, `chevron-down.svg`) — copied from `lucide-static`. Licensed under the ISC License.
- **Custom PNG icons** (`assets/icons/video.png`, `audio.png`, `subtitles.png`, `downloads.png`, `settings.png`) — supplied by the project owner. **Reminder:** verify the original source license of each supplied PNG and `assets/icons/icon.jpg` / `icon.png` before publishing publicly, and add any required attribution here.

## Runtime Tools (Downloaded into `userData` on User Consent)
OMEN does **not** commit or bundle these binaries inside its source repository. They are fetched over HTTPS with SHA-256 verification when approved by the user:

- **yt-dlp** — `https://github.com/yt-dlp/yt-dlp/releases` — Unlicense
- **Deno** — `https://github.com/denoland/deno/releases` — MIT License
- **FFmpeg & FFprobe (Windows & Linux)** — `https://github.com/BtbN/FFmpeg-Builds/releases` — **GPL-3.0-or-later** (includes `libx264`, `libx265`, etc.)
- **FFmpeg & FFprobe (macOS x64 & arm64)** — `https://ffmpeg.martin-riedl.de/` — **GPL-3.0-or-later** (includes `libx264`, `libx265`, etc.)

## Build & Framework Dependencies
- **Electron** (`45.8.2`) — MIT License
- **electron-builder** (`26.18.0`) — MIT License
