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
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async value => { window.copiedLink = value; } },
    });
  });
  const errors = [], requests = [];
  page.on('request', request => requests.push(new URL(request.url())));
  page.on('pageerror', error => errors.push(error.message));
  const url = new URL('regex/?pattern=signed-integer&platform=go&trypane-js=0', process.argv[2]);
  const input = page.getByLabel('Test text');
  const pane = page.locator('#trypane-preview-root .try-pane');
  const goWorker = path => /\/trypane\/go-[a-f0-9]{40}\/regex-worker\.mjs$/.test(path);

  await page.goto(url.href);
  await pane.waitFor();
  assert(!requests.some(({ pathname }) => goWorker(pathname)), 'Worker loaded before Run');
  await input.fill('-42');
  await pane.getByRole('button', { name: 'Run', exact: true }).click();
  await pane.getByRole('status').getByText('Match.', { exact: true }).waitFor();
  assert.equal(await pane.locator('mark').textContent(), '-42');
  assert(requests.some(({ pathname }) => goWorker(pathname)));
  assert(requests.some(({ pathname }) => /\/trypane\/go-[a-f0-9]{40}\/regex\.wasm$/.test(pathname)));
  assert(!requests.some(({ pathname }) => pathname.endsWith('/_go/regex.wasm')));
  assert(!requests.some(({ pathname, searchParams }) => !goWorker(pathname)
    && pathname.endsWith('/regex-worker.mjs') && searchParams.get('platform') === 'go'));

  const catalog = patterns.filter(p => p.expressions.go);
  const checks = catalog.flatMap(p => [
    { label: p.id + ' validate', pattern: p.expressions.go, text: '', mode: 'validate' },
    ...Object.entries(p.examples).filter(([, text]) => typeof text === 'string').flatMap(([key, text]) =>
      ['match', 'match-all'].map(mode => ({ label: p.id + ' ' + key + ' ' + mode, pattern: p.expressions.go, text, mode }))),
  ]);
  checks.push(
    { label: 'UTF-16 and optional named captures', pattern: '(?<word>[a-z]+)(?<number>[0-9]+)?', text: '🙂 abc10 de', mode: 'match-all' },
    { label: 'zero-width matches', pattern: 'a*', text: 'bbb', mode: 'match-all' },
    { label: 'truncation', pattern: 'a', text: 'a'.repeat(150), mode: 'match-all' },
    { label: 'invalid syntax', pattern: '(', text: '', mode: 'validate' },
  );
  const results = await page.evaluate(async checks => {
    const { createRunner } = await import(new URL('./runner.mjs', location.href).href);
    const { createTryPaneRegexRunner } = await import(new URL('./trypane-host.mjs', location.href).href);
    const previous = createRunner('go');
    const candidate = createTryPaneRegexRunner('go');
    const compare = result => result.status === 'match'
      ? { status: result.status, truncated: Boolean(result.truncated), matches: result.matches }
      : { status: result.status };
    const rows = [];
    for (const { label, pattern, text, mode } of checks) {
      rows.push({ label, before: compare(await previous(pattern, text, mode)), after: compare(await candidate(pattern, text, mode)) });
    }
    const groups = '(a)'.repeat(129);
    const legacyCapture = await previous(groups, '', 'validate');
    const candidateCapture = await candidate(groups, '', 'validate');
    const boundedResult = await candidate('('.repeat(110) + '.+' + ')'.repeat(110), 'a'.repeat(10000));
    return { rows, boundedStatus: boundedResult.status, legacyCapture, candidateCapture };
  }, checks);
  assert.equal(results.rows.length, checks.length);
  for (const { label, before, after } of results.rows) {
    assert.deepEqual(after, before, label);
    assert(!['load-error', 'timeout', 'error', 'canceled'].includes(after.status), label);
  }
  assert.equal(results.boundedStatus, 'limit');
  assert.equal(results.legacyCapture.status, 'valid');
  assert.equal(results.candidateCapture.status, 'invalid');
  assert.match(results.candidateCapture.message, /128 capture groups/);

  await page.getByLabel('Detail platform').selectOption('javascript');
  assert.equal(await pane.count(), 0);
  await page.getByLabel('Detail platform').selectOption('go');
  await pane.waitFor();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  assert.equal(new URL(await page.evaluate(() => window.copiedLink)).searchParams.get('trypane-go'), null);
  const previous = page.getByRole('link', { name: 'Use the previous Go runner' });
  await page.locator('#go-runner-note').getByText(/128 capture groups/).waitFor();
  assert.equal(new URL(await previous.getAttribute('href')).searchParams.get('pattern'), 'signed-integer');
  requests.length = 0;
  await previous.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-go'), '0');
  await input.fill('-42');
  await page.locator('#test-button').click();
  await page.locator('#test-status').getByText('Match.', { exact: true }).waitFor();
  assert(requests.some(({ pathname, searchParams }) => pathname.endsWith('/regex-worker.mjs') && searchParams.get('platform') === 'go'));
  assert(requests.some(({ pathname }) => pathname.endsWith('/_go/regex.wasm')));
  assert(!requests.some(({ pathname }) => pathname.includes('/trypane/') || pathname.endsWith('/trypane-host.mjs')));

  await page.getByLabel('Detail platform').selectOption('javascript');
  await page.getByLabel('Detail platform').selectOption('go');
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  assert.equal(new URL(await page.evaluate(() => window.copiedLink)).searchParams.get('trypane-go'), '0');
  assert.equal(await pane.count(), 0);

  assert.deepEqual(errors, []);
  console.log('Go Regex parity: ' + checks.length + ' checks across ' + catalog.length + ' catalog patterns and edge cases; default, result limit, and fallback verified.');
} finally {
  await browser.close();
}
