import { mountTopic } from '../shared/topic-page.mjs?v=encoding-runner-1';
import { createRunner } from '../regex/runner.mjs?v=date-topics-1';
import { platforms, recipes, validInputShape } from './recipes.mjs?v=date-topics-1';
import { dateUsage } from './usage.mjs?v=date-topics-1';

const worker = new URL('./date-worker.mjs?v=xpath-1', import.meta.url);
const runners = Object.fromEntries(Object.keys(platforms).map(platform => [platform, createRunner(platform, worker)]));
const defaultTryPaneDate = false;
const useTryPane = defaultTryPaneDate && new URL(location.href).searchParams.get('trypane-date') !== '0';
const previous = document.getElementById('previous-date-runner');
let packaged;

function updatePreviousUrl() {
  const url = new URL(location.href);
  url.searchParams.set('trypane-date', '0');
  previous.href = url.href;
}
if (useTryPane) {
  updatePreviousUrl();
  document.getElementById('date-runner-note').hidden = false;
  document.getElementById('topic-recipe').addEventListener('change', () => queueMicrotask(updatePreviousUrl));
  document.getElementById('topic-platform').addEventListener('change', () => queueMicrotask(updatePreviousUrl));
  window.addEventListener('popstate', updatePreviousUrl);
}

mountTopic({
  recipes, platforms, usage: dateUsage,
  normalizeInput: value => value.trim(),
  async run(platform, recipe, input, signal) {
    if (useTryPane) {
      if (!validInputShape(recipe, input)) return { status: 'invalid' };
      packaged ??= import('./trypane-date.mjs?v=date-stage-1').catch(() => null);
      const module = await packaged;
      if (signal.aborted) return { status: 'canceled' };
      if (module) return module.runDate(platform, recipe === 'utc-to-toronto' ? 'utc-to-zone' : recipe, input, signal);
    }
    return runners[platform](recipe, input);
  },
});
