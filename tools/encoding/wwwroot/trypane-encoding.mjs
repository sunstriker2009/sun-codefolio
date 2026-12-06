import { createTextOperationRunner } from '../regex/trypane/npm-preview/dist/src/index.js';

const workerUrl = new URL('../regex/trypane/encoding-preview/encoding-worker.mjs', import.meta.url);
const runners = new Map();

export function runEncoding(platform, operation, text, signal) {
  if (!runners.has(platform)) {
    const url = new URL(workerUrl);
    url.searchParams.set('platform', platform);
    runners.set(platform, createTextOperationRunner(url));
  }
  return runners.get(platform)(operation, text, signal);
}
