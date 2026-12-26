# OMEN Learning Log

Plain-language notes covering how OMEN works from start to finish.

## 1. Why `preload.cjs` is CommonJS while everything else is ES Modules
Node.js and modern browsers use `import` / `export` (ES Modules). However, Electron's **sandboxed** preload script runs in a restricted environment that only supports CommonJS (`require()`). That's why it is named `preload.cjs` and keeps its own frozen copy of `IPC_CHANNELS`. `tests/ipc-channels.test.js` automatically verifies that it matches `src/shared/constants.js`.

## 2. How a Click Travels Through OMEN (Walkthrough)
When you click **Analyze** on the Downloader screen:
1. **Renderer (`downloader-view.js`):** Prevents default form reload, validates the input isn't empty, calls `window.omen.inspectMedia(rawUrl)`.
2. **Preload (`preload.cjs`):** Safely forwards the call using `ipcRenderer.invoke('media:inspect', rawUrl)` without exposing `ipcRenderer`.
3. **Main IPC (`media-ipc.js`):** Checks `assertTrustedSender()`, confirms tools exist, and calls `inspectMedia(...)`.
4. **Service (`inspect-media.js`):** Validates the URL (`http:`/`https:` only), builds safe flags (`--ignore-config`, `-J`, `--flat-playlist`, `--`, `url`), and runs `spawn(ytdlp, args, { shell: false })`.
5. **Child Process (`yt-dlp`):** Prints JSON metadata to `stdout`.
6. **Back to Screen:** Main normalizes the JSON and returns `{ ok: true, data }`. The renderer updates the thumbnail, title, duration, available resolutions, codecs, and subtitle dropdowns using `textContent` (never `innerHTML`).

## 3. Atomic JSON Saves
If a program crashes while writing `settings.json` or `history.json`, the file can end up half-written and corrupted. `writeJsonFileAtomic()` in `src/services/storage/json-file.js` writes to a temporary sibling file first, then renames it over the real file in one step.

## 4. Progress Parsing Without Scraping
Instead of guessing percentages from yt-dlp's terminal progress bar, OMEN passes `--newline` and `--progress-template` with a custom `OMEN_PROGRESS|` prefix. Because Node receives data in arbitrary chunks (sometimes split mid-line), `createLineBuffer()` holds partial fragments until a newline arrives.

## 5. Stopping Downloads Cleanly
When you click **Cancel** during a merge, stopping only `yt-dlp` can leave `ffmpeg` orphaned in the background. On Windows, `run-download.js` runs `taskkill /PID <pid> /T /F` to terminate the entire process tree. On Linux/macOS, it spawns `yt-dlp` in its own detached process group and signals `-pid`.

## 6. Why We Use `<progress>` Instead of `style.width`
OMEN's Content Security Policy uses `style-src 'self'`, which blocks inline styles. Using the built-in HTML `<progress max="100" value="50">` element avoids inline CSS, stays CSP-strict, and works automatically with screen readers.

## 7. Small Experiments You Can Try
- Add a `360p` button to `#quality-buttons` in `src/renderer/index.html` (`VIDEO_QUALITIES` in `constants.js` already supports `'360'`).
- Change the default concurrency in `src/shared/constants.js` and re-run `npm test` to see what tests check.

## 8. Check Your Understanding
1. Why do we put `--` right before the URL in `build-arguments.js`?
2. Why do `openDownloadFile` and `openDownloadFolder` accept a download **ID** instead of a file path from the renderer?
