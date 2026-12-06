import { mountTryPane } from './trypane/trypane-regex-0.1.0-preview.1/src/pane.js';
import { RunController } from './trypane/trypane-regex-0.1.0-preview.1/src/runner.js';
import { RegexAdapter } from './trypane/trypane-regex-0.1.0-preview.1/src/adapters/regex.js';

const workers = {
  go: new URL('./trypane/go-preview/regex-worker.mjs', import.meta.url),
  pcre2: new URL('./trypane/pcre2-preview/regex-worker.mjs', import.meta.url),
  javascript: new URL('./trypane/javascript-preview/regex-worker.mjs', import.meta.url),
  csharp: new URL('./trypane/trypane-regex-0.1.0-preview.1/runtime/wwwroot/regex-worker.mjs', import.meta.url),
  python: new URL('./trypane/python-preview/regex-worker.mjs', import.meta.url),
};

// The comparison build uses the old worker, which does not support validation.
const packagedRegex = false;

function invalidRegexMessage(engine, message) {
  if (engine === 'pcre2' || engine === 'go') return message;
  if (engine === 'javascript') return 'Invalid JavaScript pattern. ' + message;
  if (engine === 'python') return 'Invalid Python pattern. ' + message;
  return message.startsWith('MakeException,')
    ? 'Invalid C# pattern. Check the expression and try again.'
    : 'Invalid C# pattern. ' + message;
}

export function createTryPaneRegexRunner(engine = 'csharp') {
  if (!packagedRegex || !Object.hasOwn(workers, engine)) return undefined;
  let pending;
  const controller = new RunController(new RegexAdapter(workers[engine]), state => {
    if (!pending || state.status === 'idle' || state.status === 'loading') return;
    if (state.status === 'running') {
      pending.running = true;
      return;
    }
    const { resolve, signal, running } = pending;
    pending = undefined;
    signal?.removeEventListener('abort', cancel);
    if (state.status === 'succeeded') {
      const result = state.result;
      resolve(result.status === 'invalid' ? { ...result, message: invalidRegexMessage(engine, result.message) } : result);
    } else if (state.status === 'cancelled') {
      resolve({ status: 'canceled' });
    } else {
      resolve({ status: running ? 'error' : 'load-error' });
    }
  });
  function cancel() { controller.cancel(); }

  return (pattern, text, operation, signal) => {
    if (signal?.aborted) return Promise.resolve({ status: 'canceled' });
    cancel();
    return new Promise(resolve => {
      pending = { resolve, signal, running: false };
      signal?.addEventListener('abort', cancel, { once: true });
      const mode = operation === 'validate' ? 'validate' : operation === 'match-all' ? 'all' : 'first';
      void controller.start(() => ({ pattern, text, mode }));
    });
  };
}

export function createTryPanePreview({ pattern, input, mode, platform, busy, enabled = engine => engine === 'csharp', root, runButton, outcome }) {
  let unmount;
  let mountedEngine;
  let submittedText = '';
  function sync() {
    const engine = platform.value;
    if (!enabled(engine) || !Object.hasOwn(workers, engine)) {
      unmount?.();
      unmount = undefined;
      root.hidden = true;
      runButton.hidden = false;
      outcome.hidden = false;
      return;
    }
    if (unmount && mountedEngine === engine) return;
    unmount?.();
    mountedEngine = engine;
    runButton.hidden = true;
    outcome.hidden = true;
    root.hidden = false;
    unmount = mountTryPane(root, {
      adapter: new RegexAdapter(workers[engine]),
      readInput() {
        if (busy()) throw new Error('Finish editing or running saved cases first.');
        const expression = pattern();
        if (!expression) throw new Error('Enter a ' + ({ python: 'Python', csharp: 'C#', javascript: 'JavaScript', pcre2: 'PCRE2', go: 'Go' }[engine]) + ' pattern first.');
        submittedText = input.value;
        return { pattern: expression, text: submittedText, mode: mode.value === 'match-all' ? 'all' : 'first' };
      },
      renderResult(result, target) {
        if (result.status !== 'match') return;
        const highlighted = document.createElement('pre');
        highlighted.setAttribute('aria-label', 'Highlighted input');
        highlighted.tabIndex = 0;
        let cursor = 0;
        for (const match of result.matches) {
          const end = match.index + match.text.length;
          if (match.index < cursor || end > submittedText.length || submittedText.slice(match.index, end) !== match.text) continue;
          highlighted.append(submittedText.slice(cursor, match.index));
          const mark = document.createElement('mark');
          mark.textContent = match.text || '∅';
          if (!match.text) mark.setAttribute('aria-label', 'Empty match at index ' + match.index);
          highlighted.append(mark);
          cursor = end;
        }
        highlighted.append(submittedText.slice(cursor));
        target.append(highlighted);

        const picker = document.createElement('select');
        picker.setAttribute('aria-label', 'Inspect match');
        result.matches.forEach(({ index }, item) => picker.add(new Option('Match ' + (item + 1) + ' · index ' + index, item)));
        if (result.matches.length > 1) target.append(picker);
        const details = document.createElement('pre');
        target.append(details);
        const describe = value => value === null ? 'unmatched' : JSON.stringify(value);
        function inspect() {
          const match = result.matches[Number(picker.value)];
          details.textContent = [
            'Matched ' + JSON.stringify(match.text) + ' at index ' + match.index,
            ...match.groups.map((value, index) => 'Group ' + (result.groupNumbers[index] ?? index + 1) + ' · ' + describe(value)),
            ...match.named.map(({ name, value }) => 'Name ' + name + ' · ' + describe(value)),
          ].join('\n');
        }
        picker.addEventListener('change', inspect);
        inspect();
      },
      describeResult(result) {
        if (result.status === 'invalid') return invalidRegexMessage(engine, result.message);
        if (result.status === 'no-match') return 'No match.';
        if (result.status === 'timeout') return 'The match timed out. Try shorter text.';
        if (result.status === 'limit') return 'The match reached a runner limit. Try a simpler pattern or shorter text.';
        if (result.status === 'error') return 'The Regex runner could not complete the test.';
        const count = result.matches.length;
        return mode.value === 'match' ? 'Match.' : result.truncated
          ? 'Showing the first ' + count + ' matches.'
          : count + (count === 1 ? ' match.' : ' matches.');
      },
    });
  }
  sync.reset = () => unmount?.reset();
  return sync;
}
