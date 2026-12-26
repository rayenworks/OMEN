# OMEN Architecture

OMEN uses Electron's strict multi-process security model with **no bundler, no frontend framework, and no database**.

```
Renderer (HTML/CSS/ES Modules, no Node.js)
        │  calls window.omen.<method>()
        ▼
Preload (src/preload/preload.cjs — sandboxed CommonJS contextBridge)
        │  ipcRenderer.invoke / ipcRenderer.on
        ▼
Main Process (src/main/main.js + thin IPC handlers in src/main/ipc/)
        │  validates sender & inputs, calls services
        ▼
Services (src/services/)
  ├── dependencies/  (detect OS/CPU, download & SHA-256 verify tools)
  ├── downloader/    (inspect -J, build safe args, spawn, parse progress, queue)
  ├── media/         (FFprobe verification of finished files)
  └── storage/       (atomic temp+rename JSON settings & history)
        │
        ▼
Child Processes (yt-dlp, FFmpeg, FFprobe, Deno) — spawned with shell: false
```

## Key Security Boundaries

1. **Sandbox:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
2. **CSP:** `script-src 'self'`, `style-src 'self'`, `img-src 'self' https:`, `font-src 'self'`, `connect-src 'none'`.
3. **IPC validation:** Every handler verifies `event.senderFrame.url` matches `src/renderer/index.html`.
4. **No raw paths or flags from renderer:** Open file/folder IPC takes a download ID only; yt-dlp flags are built solely by `build-arguments.js` with `--` before the URL and `--ignore-config`.
5. **Single source of truth:** The main process owns the download queue and persists it atomically to `userData/history.json`.

## Module Formats

- **Main process & services:** ES Modules (`"type": "module"` in `package.json`).
- **Renderer:** Browser ES Modules (`<script type="module" src="./js/app.js">`).
- **Preload:** CommonJS (`preload.cjs`) because Electron sandboxed preload scripts cannot use ES Module `import`.
