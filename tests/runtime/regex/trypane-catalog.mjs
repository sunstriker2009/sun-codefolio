import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const executablePath = process.env.CODEFOLIO_CHROMIUM_EXECUTABLE;
const browser = await chromium.launch(executablePath ? {
  executablePath, args: ['--single-process', '--no-zygote', '--no-sandbox'],
} : {});

try {
  const engine = process.env.CODEFOLIO_TEST_TRYPANE_ENGINE ?? 'csharp';
  const python = engine === 'python';
  const javascript = engine === 'javascript';
  const pcre2 = engine === 'pcre2';
  const go = engine === 'go';
  const otherEngine = javascript ? 'pcre2' : 'javascript';
  const errorLabel = { csharp: 'C# / .NET 10 · Invalid C# pattern', python: 'Python · Invalid Python pattern', javascript: 'JavaScript · Invalid JavaScript pattern', pcre2: 'PCRE2 · PCRE2 compile error', go: 'Go · error parsing regexp' }[engine];
  const packageKind = 'package-' + engine;
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(35_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(target => {
    const trace = window.regexTrace = { calls: [], hold: false, stopped: 0 };
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.workerUrl = new URL(url, location.href);
      }
      postMessage(message, ...rest) {
        const path = this.workerUrl.pathname;
        const kind = path.includes('/trypane/runtime-') ? 'package-csharp'
          : path.includes('/trypane/python-') ? 'package-python'
          : path.includes('/trypane/javascript-') ? 'package-javascript'
          : path.includes('/trypane/pcre2-') ? 'package-pcre2'
          : path.includes('/trypane/go-') ? 'package-go' : this.workerUrl.searchParams.get('platform');
        trace.calls.push([kind, message.mode ?? message.operation, message.text ?? message.input]);
        // Hold exactly one real worker request so the Stop assertion is deterministic.
        if (trace.hold && kind === target && message.mode === 'first') {
          this.held = true;
          trace.hold = false;
          return;
        }
        super.postMessage(message, ...rest);
      }
      terminate() {
        if (this.held) trace.stopped++;
        super.terminate();
      }
    };
  }, packageKind);

  const start = { python: 'regex/?platform=python', javascript: 'regex/?platform=javascript', pcre2: 'regex/?platform=pcre2', go: 'regex/?platform=go' };
  const url = new URL(start[engine] ?? 'regex/', process.argv[2]);
  await page.goto(url.href);
  const calls = () => page.evaluate(() => window.regexTrace.calls);
  const expression = page.getByLabel('Pattern expression');
  const save = page.getByRole('button', { name: 'Save pattern' });
  const editorStatus = page.locator('#editor-status');
  await page.getByRole('button', { name: 'New pattern' }).click();
  await page.getByLabel('Pattern title').fill('Opt-in test pattern');
  await expression.fill('(');
  await save.click();
  await editorStatus.getByText(errorLabel, { exact: false }).waitFor();
  assert.equal(await expression.getAttribute('aria-invalid'), 'true');
  assert.deepEqual(await calls(), [[packageKind, 'validate', '']]);

  await expression.fill('^[a-z]+$');
  const casesTab = page.getByRole('tab', { name: /^Saved test cases/ });
  const panel = page.getByRole('tabpanel', { name: /^Saved test cases/ });
  await casesTab.click();
  for (const [index, [name, input, expected]] of [['Letters', 'catalog', 'match'], ['Digits', '42', 'no-match']].entries()) {
    await panel.getByRole('button', { name: 'Add case' }).click();
    const row = panel.locator('li').nth(index);
    await row.getByLabel('Case name').fill(name);
    await row.getByLabel('Case input').fill(input);
    await row.getByLabel('Expected result').selectOption(expected);
  }
  await save.click();
  await page.getByRole('heading', { name: 'Opt-in test pattern', exact: true }).waitFor();
  const savedUrl = new URL(page.url());
  assert.equal(savedUrl.searchParams.get('trypane'), null);
  assert.equal(savedUrl.searchParams.get('trypane-python'), null);
  assert.equal(savedUrl.searchParams.get('trypane-js'), null);
  assert.equal(savedUrl.searchParams.get('trypane-pcre2'), null);
  assert.deepEqual(await calls(), [[packageKind, 'validate', ''], [packageKind, 'validate', '']]);

  await casesTab.click();
  const run = panel.getByRole('button', { name: 'Run cases' });
  const caseStatus = panel.getByRole('status');
  await run.click();
  await caseStatus.getByText('2 passed, 0 failed, 0 errors.').waitFor();
  assert.deepEqual((await calls()).slice(-2), [[packageKind, 'first', 'catalog'], [packageKind, 'first', '42']]);
  await page.evaluate(() => { window.regexTrace.hold = true; });
  const previousCount = (await calls()).length;
  await run.click();
  await page.waitForFunction(() => !window.regexTrace.hold);
  await panel.getByRole('button', { name: 'Stop' }).click();
  await caseStatus.getByText('Stopped.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.regexTrace.stopped), 1);
  assert.equal((await calls()).length, previousCount + 1);
  await run.click();
  await caseStatus.getByText('2 passed, 0 failed, 0 errors.').waitFor();
  assert.deepEqual((await calls()).slice(-2), [[packageKind, 'first', 'catalog'], [packageKind, 'first', '42']]);

  await page.getByRole('button', { name: 'Back to results' }).click();
  const backup = {
    format: 'codefolio.regex-backup', version: 3, tags: {}, favorites: [],
    customPatterns: [{
      id: 'custom-c150da66-d318-4271-98d6-38a65ac3024e', source: 'custom',
      title: 'Imported test pattern', expressions: { [engine]: '(', [otherEngine]: '^b+$' }, testCases: [],
    }],
  };
  const upload = () => page.locator('#backup-file').setInputFiles({
    name: 'test-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  });
  await upload();
  await page.locator('#backup-status').getByText('Imported test pattern · ' + errorLabel, { exact: false }).waitFor();
  assert.deepEqual((await calls()).at(-1), [packageKind, 'validate', '']);
  backup.customPatterns[0].expressions[engine] = '^b+$';
  await upload();
  await page.locator('#backup-status').getByText('Imported 1 pattern, 0 tags, and 0 favorites.').waitFor();
  const importCalls = [[packageKind, 'validate', ''], ['package-' + otherEngine, 'validate', '']];
  assert.deepEqual((await calls()).slice(-2), python || pcre2 || go ? importCalls.reverse() : importCalls);

  // The same browser-local cases still work with the explicit native fallback.
  if (python) savedUrl.searchParams.set('trypane-python', '0');
  else if (javascript) savedUrl.searchParams.set('trypane-js', '0');
  else if (pcre2) savedUrl.searchParams.set('trypane-pcre2', '0');
  else if (go) savedUrl.searchParams.set('trypane-go', '0');
  else savedUrl.searchParams.set('trypane', '0');
  await page.goto(savedUrl.href);
  await casesTab.click();
  await run.click();
  await caseStatus.getByText('2 passed, 0 failed, 0 errors.').waitFor();
  assert.deepEqual(await calls(), [[engine, 'match', 'catalog'], [engine, 'match', '42']]);
  assert.deepEqual(errors, []);
  console.log('Packaged ' + engine + ' validation, backup import, saved cases, stop/retry, and fallback passed.');
} finally {
  await browser.close();
}
