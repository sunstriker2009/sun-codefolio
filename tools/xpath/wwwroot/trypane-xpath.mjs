import { createTextOperationRunner } from '../regex/trypane/npm-preview/dist/src/index.js';
import { evaluateBrowserXPath } from '../regex/trypane/xpath-preview/browser.mjs';

const workerUrl = new URL('../regex/trypane/xpath-preview/xpath-worker.mjs', import.meta.url);
const runners = new Map();

export async function runXPath(platform, input, signal) {
  if (signal?.aborted) return { status: 'canceled' };
  if (platform === 'javascript') return evaluateBrowserXPath(input);
  if (!runners.has(platform)) {
    const url = new URL(workerUrl);
    url.searchParams.set('platform', platform);
    runners.set(platform, createTextOperationRunner(url));
  }
  const result = await runners.get(platform)('xpath', JSON.stringify(input), signal);
  return result.status === 'ok' ? JSON.parse(result.output) : result;
}
