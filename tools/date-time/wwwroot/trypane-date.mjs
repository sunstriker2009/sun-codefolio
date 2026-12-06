import { createTextOperationRunner } from '../regex/trypane/npm-preview/dist/src/index.js';

const workerUrl = new URL('../regex/trypane/date-preview/date-worker.mjs', import.meta.url);

export function createDateRunner(zone, zoneData) {
  const runners = new Map();
  return (platform, operation, text, signal) => {
    if (!runners.has(platform)) {
      const url = new URL(workerUrl);
      url.searchParams.set('platform', platform);
      url.searchParams.set('zone', zone);
      if (zoneData) url.searchParams.set('zoneData', zoneData);
      runners.set(platform, createTextOperationRunner(url));
    }
    return runners.get(platform)(operation, text, signal);
  };
}

export const runDate = createDateRunner('America/Toronto', new URL('./toronto.tzif', import.meta.url));
