import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IPC_CHANNELS } from '../src/shared/constants.js';

test('preload.cjs IPC_CHANNELS matches src/shared/constants.js exactly', async () => {
  const preloadSource = await fs.readFile(path.resolve('src/preload/preload.cjs'), 'utf8');
  const match = preloadSource.match(/const IPC_CHANNELS = Object\.freeze\((\{[\s\S]*?\})\);/);
  assert.ok(match, 'Could not find IPC_CHANNELS block in preload.cjs');

  // Parse simple key: 'value' pairs without executing preload.cjs directly.
  const preloadChannels = {};
  const pairRegex = /([A-Z0-9_]+)\s*:\s*'([^']+)'/g;
  let pair;
  while ((pair = pairRegex.exec(match[1])) !== null) {
    preloadChannels[pair[1]] = pair[2];
  }

  assert.deepEqual(preloadChannels, { ...IPC_CHANNELS });
});
