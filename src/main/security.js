// Enforces Content Security Policy, blocks navigation/permissions, and validates IPC senders.

import { pathToFileURL } from 'node:url';

export const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' https:",
  "font-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export function applySessionSecurity(session) {
  session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [CSP_HEADER],
      },
    });
  });

  // Deny camera, microphone, notifications, geolocation, and all other permission requests.
  session.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
}

export function applyWindowSecurity(window, rendererHtmlPath) {
  const allowedUrl = pathToFileURL(rendererHtmlPath).toString();

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  window.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl !== allowedUrl) {
      event.preventDefault();
    }
  });
}

export function assertTrustedSender(event, rendererHtmlPath) {
  const allowedUrl = pathToFileURL(rendererHtmlPath).toString();
  const senderUrl = event?.senderFrame?.url || '';
  if (senderUrl !== allowedUrl) {
    throw new Error('Blocked request from an untrusted window.');
  }
}

export function ok(data) {
  return { ok: true, data };
}

export function fail(message) {
  return { ok: false, error: message };
}
