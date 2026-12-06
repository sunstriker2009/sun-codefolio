import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const executablePath = process.env.CODEFOLIO_CHROMIUM_EXECUTABLE;
const browser = await chromium.launch(executablePath ? {
  executablePath, args: ['--single-process', '--no-zygote', '--no-sandbox'],
} : {});

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(35_000);
  const errors = [];
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  page.on('pageerror', error => errors.push(error.message));
  const regex = new URL('regex/', process.argv[2]);
  const packaged = process.env.CODEFOLIO_TRYPANE_PREVIEW === 'package';
  const start = new URL('?pattern=signed-integer&trypane-go=0', regex);
  if (!packaged) start.searchParams.set('trypane', '1');
  await page.goto(start.href);
  const pane = page.locator('#trypane-preview-root .try-pane');
  await pane.waitFor();
  assert.equal(await page.locator('#test-button').isVisible(), false);
  assert.equal(await page.locator('#test-outcome').isVisible(), false);

  const input = page.getByLabel('Test text');
  const run = pane.getByRole('button', { name: 'Run' });
  await input.fill('-42');
  await run.click();
  await pane.getByRole('status').getByText('Match.', { exact: true }).waitFor();
  assert.equal(await pane.locator('mark').textContent(), '-42');
  if (process.env.CODEFOLIO_TRYPANE_PREVIEW === 'package') {
    assert(requests.some(path => /\/trypane\/npm-[^/]+\/dist\/src\/pane\.js$/.test(path)));
    assert(requests.some(path => /\/trypane\/npm-[^/]+\/dist\/src\/adapters\/regex\.js$/.test(path)));
    assert(requests.some(path => /\/trypane\/runtime-[a-f0-9]{40}\/runtime\/wwwroot\/regex-worker\.mjs$/.test(path)));
    assert(!requests.some(path => path.includes('/trypane/trypane-regex-')));
  } else if (process.env.CODEFOLIO_TRYPANE_PREVIEW === 'legacy') {
    assert(requests.some(path => path.endsWith('/trypane/trypane-regex-0.1.0-preview.1/src/pane.js')));
    assert(requests.some(path => path.endsWith('/trypane/trypane-regex-0.1.0-preview.1/runtime/wwwroot/regex-worker.mjs')));
    assert(!requests.some(path => path.includes('/trypane/npm-')));
  }
  assert.match(await pane.locator('.try-pane__result').textContent(), /Matched "-42" at index 0/);

  await page.getByLabel('Load example').selectOption('noMatch');
  assert.equal(await input.inputValue(), '3.5');
  await pane.getByRole('status').getByText('Ready', { exact: true }).waitFor();
  await run.click();
  await pane.getByRole('status').getByText('No match.', { exact: true }).waitFor();
  assert.equal(await pane.locator('mark').count(), 0);

  if (process.env.CODEFOLIO_TRYPANE_PREVIEW === 'package') {
    // Cancel only once a real worker run is in flight, before its result can render.
    await pane.evaluate(root => {
      const status = root.querySelector('[role="status"]');
      const [runButton, cancelButton] = root.querySelectorAll('button');
      const observer = new MutationObserver(() => {
        if (status.textContent !== 'Running…') return;
        observer.disconnect();
        cancelButton.click();
      });
      observer.observe(status, { childList: true });
      runButton.click();
    });
    await pane.getByRole('status').getByText('Cancelled', { exact: true }).waitFor();
    assert.equal(await input.inputValue(), '3.5');
    assert.equal(await pane.locator('mark').count(), 0);
    await input.fill('-42');
    await run.click();
    await pane.getByRole('status').getByText('Match.', { exact: true }).waitFor();
    assert.equal(await pane.locator('mark').textContent(), '-42');
    await page.getByLabel('Load example').selectOption('noMatch');
  }

  await page.getByRole('tab', { name: /Saved test cases/ }).click();
  await page.getByRole('tabpanel', { name: /Saved test cases/ }).waitFor();
  await page.getByRole('tab', { name: 'Try It' }).click();
  assert.equal(await input.inputValue(), '3.5');

  await page.getByLabel('Detail platform').selectOption('go');
  assert.equal(await pane.count(), 0);
  assert.equal(await page.locator('#test-button').isVisible(), true);
  assert.equal(new URL(page.url()).searchParams.get('trypane'), packaged ? null : '1');
  await page.getByLabel('Detail platform').selectOption('csharp');
  await pane.waitFor();
  assert.equal(await input.inputValue(), '3.5');

  requests.length = 0;
  await page.goto(new URL('?pattern=signed-integer&trypane=0&trypane-go=0', regex).href);
  assert.equal(await pane.count(), 0);
  assert.equal(await page.locator('#test-button').isVisible(), true);
  await page.getByLabel('Test text').fill('-42');
  await page.locator('#test-button').click();
  await page.locator('#test-status').getByText('Match.', { exact: true }).waitFor();
  await page.getByLabel('Detail platform').selectOption('go');
  await page.getByLabel('Detail platform').selectOption('csharp');
  assert.equal(new URL(page.url()).searchParams.get('trypane'), '0');
  assert(!requests.some(path => path.includes('/trypane/')), 'The explicit fallback requested TryPane');

  if (process.env.CODEFOLIO_TRYPANE_PREVIEW === 'package') {
    // The catalog validates custom patterns before saving. Exercise the mounted
    // TryPane host with an invalid expression without bypassing that catalog rule.
    await page.evaluate(async () => {
      const { createTryPanePreview } = await import(new URL('./trypane-host.mjs', location.href).href);
      const fixture = document.createElement('section');
      fixture.id = 'invalid-regex-fixture';
      const expression = document.createElement('input');
      expression.setAttribute('aria-label', 'Fixture expression');
      expression.value = '(';
      const text = Object.assign(document.createElement('input'), { value: '-42' });
      const root = document.createElement('div');
      fixture.append(expression, root);
      document.body.append(fixture);
      const sync = createTryPanePreview({
        pattern: () => expression.value, input: text, mode: { value: 'match' },
        platform: { value: 'csharp' }, busy: () => false, root,
        runButton: document.createElement('button'), outcome: document.createElement('div'),
      });
      sync();
    });
    const fixture = page.locator('#invalid-regex-fixture');
    const fixtureRun = fixture.getByRole('button', { name: 'Run' });
    await fixtureRun.click();
    await fixture.getByRole('status').getByText(/^Invalid C# pattern\./).waitFor();
    assert.equal(await fixture.locator('mark').count(), 0);
    await fixture.getByLabel('Fixture expression').fill('[+-]?[0-9]+');
    await fixtureRun.click();
    await fixture.getByRole('status').getByText('Match.', { exact: true }).waitFor();
    assert.equal(await fixture.locator('mark').textContent(), '-42');
  }
  if (packaged) {
    // A direct link to another platform must not load TryPane just to show its runner.
    requests.length = 0;
    await page.goto(new URL('?pattern=signed-integer&platform=go&trypane-go=0', regex).href);
    await page.getByLabel('Test text').fill('-42');
    await page.locator('#test-button').click();
    await page.locator('#test-status').getByText('Match.', { exact: true }).waitFor();
    assert(!requests.some(path => path.includes('/trypane/') || path.endsWith('/trypane-host.mjs')));

    await page.goto(new URL('?pattern=signed-integer&trypane=1', regex).href);
    await pane.waitFor();

    // A failed package-module request leaves the previous C# runner usable.
    await page.route('**/trypane-host.mjs?*', route => route.abort());
    await page.goto(new URL('?pattern=signed-integer', regex).href);
    await page.locator('#test-status').getByText(/TryPane could not load/).waitFor();
    assert.equal(await pane.count(), 0);
    await page.getByLabel('Test text').fill('-42');
    await page.locator('#test-button').click();
    await page.locator('#test-status').getByText('Match.', { exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('TryPane C# matching, cancellation, and fallback passed in Chromium.');
} finally {
  await browser.close();
}
