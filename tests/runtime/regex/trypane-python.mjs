import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { patterns } from '../../../tools/regex-preview/wwwroot/patterns.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const executablePath = process.env.CODEFOLIO_CHROMIUM_EXECUTABLE;
const browser = await chromium.launch(executablePath ? {
  executablePath, args: ['--single-process', '--no-zygote', '--no-sandbox'],
} : {});

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(35_000);
  const errors = [], requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  page.on('pageerror', error => errors.push(error.message));
  const url = new URL('regex/?pattern=signed-integer&platform=python', process.argv[2]);
  const testText = page.getByLabel('Test text');

  await page.goto(url.href);
  const pane = page.locator('#trypane-preview-root .try-pane');
  await pane.waitFor();
  assert.equal(await page.locator('#test-button').isVisible(), false);
  assert(!requests.some(path => path.includes('/_python/')), 'TryPane preloaded Pyodide before Run');
  await testText.fill('-42');
  await pane.getByRole('button', { name: 'Run' }).click();
  await pane.getByRole('status').getByText('Match.', { exact: true }).waitFor();
  assert.equal(await pane.locator('mark').textContent(), '-42');
  assert(requests.some(path => /\/trypane\/python-[a-f0-9]{40}\/regex-worker\.mjs$/.test(path)));
  assert(requests.some(path => path.endsWith('/_python/314.0.8/pyodide.asm.wasm')));
  assert(!requests.some(path => path.endsWith('/python-regex.mjs')));
  await page.getByLabel('Load example').selectOption('noMatch');
  await pane.getByRole('button', { name: 'Run' }).click();
  await pane.getByRole('status').getByText('No match.', { exact: true }).waitFor();

  const catalog = patterns.filter(p => p.expressions.python);
  const checks = catalog.flatMap(p => [
    { label: p.id + ' validate', pattern: p.expressions.python, text: '', mode: 'validate' },
    ...Object.entries(p.examples).filter(([, text]) => typeof text === 'string').flatMap(([key, text]) =>
      ['match', 'match-all'].map(mode => ({ label: p.id + ' ' + key + ' ' + mode, pattern: p.expressions.python, text, mode }))),
  ]);
  checks.push(
    { label: 'Unicode and named/optional groups', pattern: '(?P<word>[a-z]+)([0-9]+)?', text: '🙂 abc10 de', mode: 'match-all' },
    { label: 'zero-width matches', pattern: '(?=a)', text: 'banana', mode: 'match-all' },
    { label: 'truncation', pattern: 'a', text: 'a'.repeat(150), mode: 'match-all' },
    { label: 'invalid syntax', pattern: '(', text: '', mode: 'validate' },
  );
  const results = await page.evaluate(async checks => {
    const { createRunner } = await import(new URL('./runner.mjs', location.href).href);
    const { createTryPaneRegexRunner } = await import(new URL('./trypane-host.mjs', location.href).href);
    const previous = createRunner('python');
    const candidate = createTryPaneRegexRunner('python');
    const compare = result => result.status === 'match'
      ? { status: result.status, truncated: Boolean(result.truncated), matches: result.matches }
      : { status: result.status };
    const rows = [];
    for (const { label, pattern, text, mode } of checks) {
      const before = await previous(pattern, text, mode);
      const after = await candidate(pattern, text, mode);
      rows.push({ label, before: compare(before), after: compare(after) });
    }
    const groups = '(a)'.repeat(129);
    const groupLimit = [await previous(groups, '', 'validate'), await candidate(groups, '', 'validate')];
    return { rows, groupLimit };
  }, checks);
  assert.equal(results.rows.length, checks.length);
  for (const { label, before, after } of results.rows) {
    assert.deepEqual(after, before, label);
    assert(!['load-error', 'timeout', 'error', 'canceled'].includes(after.status), label);
  }
  assert.equal(results.groupLimit[0].status, 'valid');
  assert.equal(results.groupLimit[1].status, 'invalid');
  assert.match(results.groupLimit[1].message, /128 capture groups/);

  await page.getByLabel('Detail platform').selectOption('javascript');
  assert.equal(await pane.count(), 0);
  await page.getByLabel('Detail platform').selectOption('python');
  await pane.waitFor();
  assert.equal(new URL(page.url()).searchParams.get('trypane-python'), null);
  const previousRunner = page.getByRole('link', { name: 'Use the previous Python runner' });
  await page.locator('#python-runner-note').getByText(/128 capture groups/).waitFor();
  assert.equal(new URL(await previousRunner.getAttribute('href')).searchParams.get('pattern'), 'signed-integer');
  requests.length = 0;
  await previousRunner.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-python'), '0');
  await testText.fill('-42');
  await page.locator('#test-button').click();
  await page.locator('#test-status').getByText('Match.', { exact: true }).waitFor();
  assert(requests.some(path => path.endsWith('/python-regex.mjs')));
  assert(!requests.some(path => path.includes('/trypane/') || path.endsWith('/trypane-host.mjs')));
  await page.getByLabel('Detail platform').selectOption('javascript');
  await page.getByLabel('Detail platform').selectOption('python');
  assert.equal(new URL(page.url()).searchParams.get('trypane-python'), '0');
  assert.equal(await pane.count(), 0);

  url.searchParams.set('trypane-python', '1');
  await page.goto(url.href);
  await pane.waitFor();
  assert.equal(new URL(page.url()).searchParams.get('trypane-python'), '1');
  assert.deepEqual(errors, []);
  console.log('Python Regex parity: ' + checks.length + ' checks across ' + catalog.length + ' catalog patterns and edge cases; default, capture limit, and fallback verified.');
} finally {
  await browser.close();
}
