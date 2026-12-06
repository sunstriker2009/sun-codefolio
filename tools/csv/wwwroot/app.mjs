import { mountTopic } from '../shared/topic-page.mjs?v=encoding-runner-1';
import { createRunner } from '../regex/runner.mjs?v=xpath-1';
import { normalizeCsvInput, platforms, recipes } from './recipes.mjs?v=csv-1';
import { csvUsage } from './usage.mjs?v=csv-1';

const worker = new URL('./csv-worker.mjs?v=csv-1', import.meta.url);
const runners = Object.fromEntries(Object.keys(platforms).map(platform => [platform, createRunner(platform, worker)]));
const defaultTryPaneCsv = false;
const useTryPane = defaultTryPaneCsv && new URL(location.href).searchParams.get('trypane-csv') !== '0';
const previous = document.getElementById('previous-csv-runner');
let packaged;

function updatePreviousUrl() {
  const url = new URL(location.href);
  url.searchParams.set('trypane-csv', '0');
  previous.href = url.href;
}
if (useTryPane) {
  updatePreviousUrl();
  document.getElementById('csv-runner-note').hidden = false;
  document.getElementById('topic-recipe').addEventListener('change', () => queueMicrotask(updatePreviousUrl));
  document.getElementById('topic-platform').addEventListener('change', () => queueMicrotask(updatePreviousUrl));
  window.addEventListener('popstate', updatePreviousUrl);
}

mountTopic({
  recipes, platforms, usage: csvUsage,
  async run(platform, recipe, text, signal) {
    if (useTryPane) {
      packaged ??= import('./trypane-csv.mjs?v=csv-stage-1').catch(() => null);
      const module = await packaged;
      if (signal.aborted) return { status: 'canceled' };
      if (module) return module.runCsv(platform, text, signal);
    }
    return runners[platform](recipe, normalizeCsvInput(text));
  },
});
