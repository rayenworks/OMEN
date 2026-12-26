import test from 'node:test';
import assert from 'node:assert/strict';
import { createDownloadQueue } from '../src/services/downloader/download-queue.js';
import { DOWNLOAD_STATUS } from '../src/shared/constants.js';

function waitTick() {
  return new Promise((resolve) => setTimeout(resolve, 15));
}

test('queue enforces concurrency limit and completes items in FIFO order', async () => {
  const startedOrder = [];
  const resolvers = new Map();

  const queue = createDownloadQueue({
    maxConcurrent: 2,
    startTask: (job) => {
      startedOrder.push(job.id);
      return new Promise((resolve) => {
        resolvers.set(job.id, resolve);
      });
    },
  });

  queue.enqueue({ id: 'job-1', title: 'One' });
  queue.enqueue({ id: 'job-2', title: 'Two' });
  queue.enqueue({ id: 'job-3', title: 'Three' });
  await waitTick();

  assert.deepEqual(startedOrder, ['job-1', 'job-2']);
  assert.equal(queue.getActiveCount(), 2);

  resolvers.get('job-1')({ filePath: 'one.mp4' });
  await waitTick();

  assert.deepEqual(startedOrder, ['job-1', 'job-2', 'job-3']);
  assert.equal(queue.getItemById('job-1').status, DOWNLOAD_STATUS.COMPLETED);

  resolvers.get('job-2')({ filePath: 'two.mp4' });
  resolvers.get('job-3')({ filePath: 'three.mp4' });
  await waitTick();

  assert.equal(queue.getActiveCount(), 0);
  assert.equal(queue.getItemById('job-3').status, DOWNLOAD_STATUS.COMPLETED);
});

test('queue handles failure without stopping others, supports cancel and retry', async () => {
  const cancelledIds = [];
  let shouldFailJob1 = true;

  const queue = createDownloadQueue({
    maxConcurrent: 1,
    startTask: async (job) => {
      if (job.id === 'job-1' && shouldFailJob1) {
        throw new Error('Network failed');
      }
      return { filePath: `${job.id}.mp4` };
    },
    cancelTask: (id) => cancelledIds.push(id),
  });

  queue.enqueue({ id: 'job-1', title: 'One' });
  queue.enqueue({ id: 'job-2', title: 'Two' });
  await waitTick();

  assert.equal(queue.getItemById('job-1').status, DOWNLOAD_STATUS.FAILED);
  assert.equal(queue.getItemById('job-2').status, DOWNLOAD_STATUS.COMPLETED);

  shouldFailJob1 = false;
  queue.retry('job-1');
  await waitTick();
  assert.equal(queue.getItemById('job-1').status, DOWNLOAD_STATUS.COMPLETED);

  queue.enqueue({ id: 'job-3', title: 'Three' });
  queue.cancel('job-3');
  assert.equal(queue.getItemById('job-3').status, DOWNLOAD_STATUS.CANCELLED);
  assert.equal(cancelledIds.length, 1);
});
