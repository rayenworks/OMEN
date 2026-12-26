# OMEN: Master Development Prompt

## 0. Your role and how we work

You are a senior software engineer **and a patient teacher**. You will build OMEN with me, one milestone at a time. I am the project owner and a beginner. A working app that I cannot understand counts as a failure.

Rules of engagement:

1. Do **not** build the whole app at once. Work on one milestone, then **stop and wait** until I say "continue".
2. Start now with **Milestone 0 only**: ask which operating system I use, check your plan against current official documentation, point out any problems, and show the plan. Write no application code yet.
3. If something in this document is wrong, outdated or risky, say so, explain why in simple words, propose a fix and wait for my approval.
4. Never say something works unless you ran it. If you could not test it, say "not tested".
5. Before adding any npm package, tell me what it does and why we cannot reasonably write it ourselves.
6. Check current versions and command options of Electron, yt-dlp, FFmpeg, Deno and electron-builder before using them. Do not rely on memory.

## 1. Project

**OMEN** is an open-source desktop media downloader for Windows 10/11, Linux and macOS. It gives people who do not use a terminal a graphical interface for yt-dlp.

No ads, accounts, subscriptions, tracking, telemetry or cloud backend. The only network traffic is fetching media information and media, loading thumbnails, and downloading or updating the tools OMEN needs.

OMEN does not bypass DRM. The README must say that users are responsible for having the right to download content.

## 2. About me

I know HTML, CSS, JavaScript, Node.js, Express, basic backend structure, MongoDB and Mongoose. I am new to Electron, child processes, IPC and packaging. I want to read this code, change it on my own and debug it.

## 3. Technology

Use: Electron, vanilla JavaScript, HTML5, CSS3, Node.js, yt-dlp, FFmpeg, FFprobe, Deno (see section 9), my own icons plus Lucide for missing ones, electron-builder.

Do not use: React, Vue, Angular, TypeScript, Express, any database, any external backend, CSS frameworks, or a bundler.

Modules: use ES Modules in the main process and renderer. **The preload script must be CommonJS (`preload.cjs`)** because sandboxed preload scripts cannot use ES Module imports. Explain this difference to me.

Icons: I supply five PNG files in `assets/icons/`. Use them exactly for these jobs:

| File | Used for |
|---|---|
| `video.png` | Video download type |
| `audio.png` | Audio download type |
| `subtitles.png` | Subtitles download type |
| `downloads.png` | Downloads navigation |
| `settings.png` | Settings navigation |

They are black, so color them with CSS `mask-image` and `background-color: currentColor`. For other actions (folder, cancel, retry, open), copy only the needed SVG files from `lucide-static`. No CDN. Remind me to check the license of my five icons and add any required credit to `THIRD_PARTY_NOTICES.md`.

Storage: plain JSON files in Electron's `userData` folder. Write to a temporary file and then rename it, so a crash cannot leave a half-written file.

## 4. Folder structure

Follow this structure. Create a file only when a milestone needs it. If you want to change it, ask first.

```
omen/
├── package.json
├── electron-builder.yml
├── README.md
├── LICENSE
├── THIRD_PARTY_NOTICES.md
├── .gitignore
├── .github/workflows/build.yml
├── docs/
│   ├── LEARNING.md            # plain-language explanations, grows each milestone
│   └── ARCHITECTURE.md        # how the parts communicate
├── assets/
│   ├── fonts/                 # Libre Baskerville and Inter, with their license files
│   └── icons/                 # app icon, my five PNGs, Lucide SVGs
├── src/
│   ├── main/
│   │   ├── main.js            # app start, window creation
│   │   ├── security.js        # CSP, navigation and permission rules
│   │   └── ipc/
│   │       ├── media-ipc.js
│   │       ├── download-ipc.js
│   │       ├── settings-ipc.js
│   │       └── dependency-ipc.js
│   ├── preload/
│   │   └── preload.cjs
│   ├── services/
│   │   ├── downloader/
│   │   │   ├── inspect-media.js    # read metadata
│   │   │   ├── build-arguments.js  # user choices -> yt-dlp arguments
│   │   │   ├── run-download.js     # start and stop one process
│   │   │   ├── parse-progress.js
│   │   │   └── download-queue.js   # waiting list and concurrency
│   │   ├── media/
│   │   │   └── probe-file.js       # FFprobe check of finished files
│   │   ├── dependencies/
│   │   │   ├── platform.js         # OS and CPU detection
│   │   │   ├── sources.js          # URLs, versions, checksums
│   │   │   └── install-tools.js
│   │   └── storage/
│   │       ├── json-file.js
│   │       ├── settings-store.js
│   │       └── history-store.js
│   ├── shared/
│   │   └── constants.js            # statuses, IPC channel names
│   └── renderer/
│       ├── index.html
│       ├── css/
│       │   ├── variables.css
│       │   ├── base.css
│       │   ├── layout.css
│       │   ├── components.css
│       │   ├── downloader.css
│       │   ├── downloads.css
│       │   └── settings.css
│       └── js/
│           ├── app.js              # startup and navigation
│           ├── downloader-view.js
│           ├── downloads-view.js
│           ├── settings-view.js
│           └── ui-helpers.js
└── tests/
    ├── build-arguments.test.js
    ├── parse-progress.test.js
    ├── download-queue.test.js
    └── fixtures/                   # saved sample yt-dlp output
```

The preload cannot import `constants.js` when sandboxed, so it may repeat the channel names. Keep them identical and add a test that checks this.

## 5. Coding standards (strict)

**File separation:** HTML, CSS and JavaScript always live in separate files. No `<style>` blocks, no `style=""` attributes, no inline `<script>` code, no `onclick=""` attributes. HTML links to `.css` files and loads `.js` files with `<script type="module" src="...">`.

**Beginner-readable code:**

- One function does one job. Aim for under 30 lines.
- Keep files under about 200 lines. Split by responsibility when they grow.
- Full, descriptive names: `downloadList`, not `dl`.
- Prefer plain functions and objects. Use a class only if it is clearly simpler, and explain why.
- Use `async`/`await`, not long `.then()` chains.
- Use `if` statements and early returns, not nested ternaries.
- No clever one-liners, factories, dependency injection or custom event systems.
- Use `map`, `filter` and `find` when they read clearly; otherwise use a `for...of` loop.
- Each file starts with a short comment saying what it does.
- Comments explain **why**, and explain anything new to a beginner.
- Every `try`/`catch` must do something useful. Never swallow an error.
- No placeholder functions that pretend to work.

Entry-level style never means skipping security, error handling or cleanup.

## 6. Architecture

- **Renderer:** draws the interface and reacts to clicks. No Node.js access.
- **Preload:** exposes a small `window.omen` object through `contextBridge`, one named method per action. Never expose `ipcRenderer` itself.
- **Main process:** files, child processes, settings and dependencies. IPC files stay thin: check input, call a service, return a result.
- **Services:** the real logic. Keep the argument builder, progress parser and queue free of Electron imports so they can be tested with plain Node.

The main process owns the download list and is the single source of truth. The renderer asks for it and receives updates.

Every IPC request returns `{ ok: true, data }` or `{ ok: false, error }` with a message a normal user understands. Keep technical details in a log with a "Copy details" button.

**Errors to handle:** invalid URL, unsupported website, unavailable media, network failure, missing tools, failed FFmpeg processing, low disk space (where it can be detected), permission errors, invalid download folder, cancelled downloads and a process that stops unexpectedly. Each needs a clear message and a next step. Never show raw stack traces on screen; write them to a local log.

## 7. Security

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- A strict Content Security Policy. Allow HTTPS images only for thumbnails.
- Block in-app navigation and new windows. Deny permission requests. Do not use `shell.openExternal` on unchecked URLs.
- Validate every IPC argument in the main process, including the sender.
- Accept only `http:` and `https:` URLs.
- Run tools with `spawn()` and an argument array. Never use `shell: true` or build command strings.
- Put `--` before the URL so it cannot be read as an option. Use `--ignore-config`.
- The renderer sends choices (quality, format), never raw yt-dlp arguments or executable paths. "Open file" and "Open folder" take a download ID, not a path.
- Treat titles and other metadata as untrusted text: use `textContent`, never `innerHTML`.

## 8. Talking to yt-dlp

- Inspect with JSON output (`-J`). Use `--flat-playlist` for a fast playlist listing, then inspect single items only when needed.
- Get progress from `--progress-template` with `--newline`. Do not scrape the human-readable progress bar. Output can arrive in partial chunks, so split it into lines safely.
- Get the final file path from yt-dlp itself (for example an `after_move` print, with simulation disabled), never by guessing the filename.
- Pass the locations of FFmpeg and Deno explicitly. Do not depend on the system PATH.
- Send progress to the interface at most a few times per second.
- **Cancel:** stop the whole process tree, including FFmpeg. Windows and Unix need different code. Remove only the temporary files belonging to that job.
- On app quit, warn about active downloads and stop all child processes.
- No pause button. "Retry" starts the job again and reuses partial files when yt-dlp can.

## 9. Required tools

OMEN manages **yt-dlp, FFmpeg, FFprobe and Deno** itself. Full YouTube support in yt-dlp needs an external JavaScript runtime, and Deno is the recommended one. Use the official standalone yt-dlp executables, which include the matching solver scripts.

- On first launch, show what will be downloaded, the size and the source, then download into `userData`. Do not commit binaries to Git.
- Detect OS and CPU (x64 and arm64), and say clearly when a combination is not supported.
- Use HTTPS, verify a SHA-256 checksum, set executable permission on macOS and Linux, and run a version check.
- Download to a temporary location first. Replace the working copy only after the new one passes, and never during a download.
- Show versions in Settings, with "Check for updates" and "Repair".
- Keep every source URL in `sources.js`.

**FFmpeg warning:** the FFmpeg project does not publish its own ready-made binaries, and the yt-dlp FFmpeg builds have no macOS version. In Milestone 0, research current sources for each platform (including Apple Silicon), check their licenses (GPL or LGPL), and let me approve them.

For unpacking archives, propose the simplest reliable method for all three systems.

## 10. Features

**Inspect:** paste URL, validate, show title, thumbnail, channel, duration and the real available formats, resolutions and codecs.

**Video:** Best, 2160p, 1440p, 1080p, 720p, 480p and other resolutions. MP4, MKV, WebM. Codec choice among H.264, H.265, AV1, VP9. Merge separate video and audio with FFmpeg.

**Audio:** MP3, WAV, FLAC, AAC, M4A, Opus, with quality choice. Explain in the UI that converting to FLAC or WAV does not improve the source quality.

**Subtitles:** manual and automatic (clearly labelled), language choice, SRT, VTT and other supported formats, embedding where the container allows, and subtitles-only download.

**Playlists:** show information and item count, select all or individual items, track each item separately. One failed item must not stop the others.

**Download manager:** queue, configurable concurrency (default 2, range 1 to 5), percentage, speed, time remaining, states (queued, downloading, processing, completed, failed, cancelled), retry, cancel, open file, open folder. Keep history after restart; mark interrupted jobs as failed with a retry button. Do not overwrite existing files silently.

**Format rules:** only offer combinations that will really work. Disable the rest and say why. Never promise a resolution or codec the source does not have (H.265 is often missing). Merge or remux without re-encoding by default; if re-encoding is needed, warn that it is slow and ask first.

## 11. Design

Dark, calm, minimal and flat, with a red accent. This design is approved: do not invent another style. If I attach a screenshot of the mockup, match it. Keep every value below in `variables.css`.

**Colors**

| Use | Value |
|---|---|
| Page background | `#1C1917` |
| Raised surface, thumbnail placeholder | `#292524` |
| Divider lines | `#44403C` |
| Input and unselected button border | `#57534E` |
| Main text | `#FAFAF9` |
| Secondary text and placeholders | `#A8A29E` |
| Unselected button text | `#D6D3D1` |
| Red accent: primary buttons, selected options, active tab underline | `#DC2626` |
| Red button hover / pressed | `#B91C1C` / `#991B1B` |
| Error text on the dark background | `#F87171` |

Because red is the main accent, never show an error or a destructive action by color alone: add an icon and words, and use an outlined button for destructive actions.

**Fonts**

- Display: **Libre Baskerville 700** for the OMEN name, page headings and the video title only. Fallback: Georgia, serif.
- Body: **Inter** for everything else: 400 for text, 600 for buttons. Fallback: system-ui, sans-serif.
- Bundle both locally with `@font-face` (copy `.woff2` files from the `@fontsource` packages, include their SIL Open Font License). Never load fonts from the internet. Warn in the console if a font fails to load.

Sizes: page heading 40px, OMEN name and video title 22px, body and buttons 15px, labels and metadata 13px.

**Shape and spacing**

- Square corners everywhere (`border-radius: 0`). No shadows, no gradients.
- Spacing in steps of 12px (12, 24, 36, 48, 72).
- One centered column, at most 680px wide.
- Inputs and buttons at least 48px high. Primary buttons have 36px side padding.
- 1px divider lines separate sections instead of cards.
- Visible 2px focus outline. Short transitions that respect "reduce motion".

**Top bar:** "OMEN" on the left; the three navigation items on the right; 2px red underline on the active one; a divider line below.

**Downloader screen, top to bottom:** heading "Paste a link.", URL input with Analyze button, media preview (220×124 thumbnail, title, channel and duration) between two divider lines, download type buttons with icons, quality, format, then the save folder and Download button.

**Downloads and Settings** use the same top bar, column, colors and divider lines. Downloads is a flat list with a thin red progress bar on each active row.

Red is only an accent: do not use YouTube's logo, name or branding.

**Navigation:** Downloader, Downloads, Settings.

- **Downloader:** URL input, preview, format options, download button. Include an output folder picker (starting at the default folder). The folder is chosen through a system dialog opened by the main process. Show the common choices first and put codec and subtitle details under "Advanced".
- **Downloads:** active, queued, completed, failed and cancelled.
- **Settings:** folder, default quality, audio format, concurrency, tools and versions, and the OMEN app version.

Every screen needs empty, loading and error states. It must work by keyboard, with visible focus and readable contrast.

## 12. Performance

Fast startup (do not block it with update checks), no background polling, limited concurrency, let yt-dlp write directly to disk, update only the changed row in the list, no unnecessary re-encoding, clean up processes and listeners.

## 13. Milestones

Each one must run before the next begins.

0. Questions, research, risks and plan. No app code.
1. Secure Electron window, three screens with navigation, font and theme, one example IPC call.
2. Tool detection and installation (on my operating system first).
3. URL inspection and media preview.
4. One video download with progress and cancel.
5. Quality, container and codec choices.
6. Audio downloads.
7. Subtitles.
8. Queue, concurrency, retry, history, open file and folder.
9. Playlists.
10. Settings and tool updates.
11. Polish, accessibility, error messages, all platforms.
12. Packaging, GitHub Actions and documentation.

## 14. After every milestone, report

1. What now works, in plain language.
2. Files created or changed, and each one's job.
3. Important functions: input, output, and why they exist.
4. One walkthrough of a real action, step by step: click → renderer → preload → main → service → child process → back to the screen.
5. Commands you ran and their real results, plus steps for me to test by hand.
6. What is unfinished or not tested.
7. A small change I can try myself, and two questions to check my understanding.

Also add the explanation to `docs/LEARNING.md`, and suggest a Git commit message. Fix critical problems before asking to continue.

## 15. Testing

Use Node's built-in `node:test`. Test the argument builder, progress parser, queue, URL validation and settings handling with saved sample output, without internet access.

Keep a manual checklist for: single video, audio only, subtitles, playlist, cancel during download and during merge, no internet, disk full or read-only folder, file name with unusual characters, and missing tools. Use content that is free to download for testing.

## 16. Packaging and publishing

- electron-builder: Windows installer (NSIS), Linux AppImage and deb, macOS dmg for x64 and arm64.
- GitHub Actions builds each platform on its own runner and runs tests first.
- Explain unsigned-app warnings on Windows and macOS. Signing and notarization are optional later steps that may cost money. Never commit secrets.
- README: features, installation, build steps, supported platforms, tested versus untested, troubleshooting.
- Ask me to choose a license (explain MIT and GPL simply). List all third-party licenses in `THIRD_PARTY_NOTICES.md`.
- Include the license files for Libre Baskerville and Inter.
- Do not call the app production-ready without real testing on each platform.

**Begin with Milestone 0 now.**
