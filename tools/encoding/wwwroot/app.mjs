import { mountTopic } from '../shared/topic-page.mjs?v=encoding-runner-1';
import { createRunner } from '../regex/runner.mjs?v=date-topics-1';
import { platforms, recipes } from './recipes.mjs?v=topics-2';
import { encodingUsage } from './usage.mjs?v=topics-2';

const worker = new URL('./encoding-worker.mjs?v=xpath-1', import.meta.url);
const runners = Object.fromEntries(Object.keys(platforms).map(platform => [platform, createRunner(platform, worker)]));
const defaultTryPaneEncoding = false;
const pageUrl = new URL(location.href);
const useTryPane = defaultTryPaneEncoding && pageUrl.searchParams.get('trypane-encoding') !== '0';
const previous = document.getElementById('previous-encoding-runner');
let packaged;

function updatePreviousUrl() {
  const url = new URL(location.href);
  url.searchParams.set('trypane-encoding', '0');
  previous.href = url.href;
}
if (useTryPane) {
  updatePreviousUrl();
  document.getElementById('encoding-runner-note').hidden = false;
  document.getElementById('topic-recipe').addEventListener('change', () => queueMicrotask(updatePreviousUrl));
  document.getElementById('topic-platform').addEventListener('change', () => queueMicrotask(updatePreviousUrl));
  window.addEventListener('popstate', updatePreviousUrl);
}

mountTopic({
  recipes, platforms, usage: encodingUsage,
  async run(platform, operation, text, signal) {
    if (useTryPane) {
      packaged ??= import('./trypane-encoding.mjs?v=encoding-stage-1').catch(() => null);
      const module = await packaged;
      if (signal.aborted) return { status: 'canceled' };
      if (module) return module.runEncoding(platform, operation, text, signal);
    }
    return runners[platform](operation, text);
  },
});
