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
  const url = new URL('regex/?pattern=signed-integer&platform=pcre2&trypane-go=0', process.argv[2]);
  const input = page.getByLabel('Test text');
  const pane = page.locator('#trypane-preview-root .try-pane');
  const pcre2Worker = path => /\/trypane\/pcre2-[a-f0-9]{40}\/regex-worker\.mjs$/.test(path);

  await page.goto(url.href);
  await pane.waitFor();
  assert(!requests.some(({ pathname }) => pcre2Worker(pathname) || pathname.includes('/_pcre2/')), 'PCRE2 loaded before Run');
  await input.fill('-42');
  await pane.getByRole('button', { name: 'Run', exact: true }).click();
  await pane.getByRole('status').getByText('Match.', { exact: true }).waitFor();
  assert.equal(await pane.locator('mark').textContent(), '-42');
  assert(requests.some(({ pathname }) => pcre2Worker(pathname)));
  assert(requests.some(({ pathname }) => pathname.endsWith('/regex/_pcre2/10.49.3/dist/pcre2.js')));
  assert(!requests.some(({ pathname, searchParams }) => !pcre2Worker(pathname)
    && pathname.endsWith('/regex-worker.mjs') && searchParams.get('platform') === 'pcre2'));

  const catalog = patterns.filter(p => p.expressions.pcre2);
  const checks = catalog.flatMap(p => [
    { label: p.id + ' validate', pattern: p.expressions.pcre2, text: '', mode: 'validate' },
    ...Object.entries(p.examples).filter(([, text]) => typeof text === 'string').flatMap(([key, text]) =>
      ['match', 'match-all'].map(mode => ({ label: p.id + ' ' + key + ' ' + mode, pattern: p.expressions.pcre2, text, mode }))),
  ]);
  checks.push(
    { label: 'UTF-16 and optional named captures', pattern: '(?<word>[a-z]+)(?<number>[0-9]+)?', text: '🙂 abc10 de', mode: 'match-all' },
    { label: 'PCRE2 match reset', pattern: String.raw`prefix\K[0-9]+`, text: '🙂 prefix42', mode: 'match-all' },
    { label: 'PCRE2 partial UTF-8 character', pattern: String.raw`\C`, text: '🙂', mode: 'match' },
    { label: 'zero-width matches', pattern: '(?=a)', text: 'banana', mode: 'match-all' },
    { label: 'truncation', pattern: 'a', text: 'a'.repeat(150), mode: 'match-all' },
    { label: 'invalid syntax', pattern: '(', text: '', mode: 'validate' },
  );
  const results = await page.evaluate(async checks => {
    const { createRunner } = await import(new URL('./runner.mjs', location.href).href);
    const { createTryPaneRegexRunner } = await import(new URL('./trypane-host.mjs', location.href).href);
    const previous = createRunner('pcre2');
    const candidate = createTryPaneRegexRunner('pcre2');
    const compare = result => result.status === 'match'
      ? { status: result.status, truncated: Boolean(result.truncated), matches: result.matches }
      : { status: result.status };
    const rows = [];
    for (const { label, pattern, text, mode } of checks) {
      rows.push({ label, before: compare(await previous(pattern, text, mode)), after: compare(await candidate(pattern, text, mode)) });
    }
    const captureCap = await candidate('(a)'.repeat(128), '', 'validate');
    const tooMany = '(a)'.repeat(129);
    const legacyCapture = await previous(tooMany, '', 'validate');
    const candidateCapture = await candidate(tooMany, '', 'validate');
    const smallBudget = '(*LIMIT_MATCH=1)a+b';
    const engineLimit = await candidate(smallBudget, 'aaab', 'match');
    const outputLimit = await candidate('(?=(.{100}))'.repeat(100), 'a'.repeat(1000), 'match-all');
    const recovery = await candidate('a', 'a', 'match');
    return { rows, captureCap, legacyCapture, candidateCapture, engineLimit, outputLimit, recovery };
  }, checks);
  assert.equal(results.rows.length, checks.length);
  for (const { label, before, after } of results.rows) {
    assert.deepEqual(after, before, label);
    assert(!['load-error', 'timeout', 'error', 'canceled'].includes(after.status), label);
  }
  assert.equal(results.captureCap.status, 'valid');
  assert.equal(results.legacyCapture.status, 'valid');
  assert.equal(results.candidateCapture.status, 'invalid');
  assert.match(results.candidateCapture.message, /128 capture groups/);
  assert.equal(results.engineLimit.status, 'limit');
  assert.match(results.outputLimit.message, /result exceeds its size limit/);
  assert.equal(results.recovery.status, 'match');

  await page.getByLabel('Detail platform').selectOption('go');
  assert.equal(await pane.count(), 0);
  await page.getByLabel('Detail platform').selectOption('pcre2');
  await pane.waitFor();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  assert.equal(new URL(await page.evaluate(() => window.copiedLink)).searchParams.get('trypane-pcre2'), null);
  const previous = page.getByRole('link', { name: 'Use the previous PCRE2 runner' });
  await page.locator('#pcre2-runner-note').getByText(/128 capture groups/).waitFor();
  requests.length = 0;
  await previous.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-pcre2'), '0');
  await input.fill('-42');
  await page.locator('#test-button').click();
  await page.locator('#test-status').getByText('Match.', { exact: true }).waitFor();
  assert(requests.some(({ pathname, searchParams }) => pathname.endsWith("/regex-worker.mjs") && searchParams.get('platform') === 'pcre2'));
  assert(!requests.some(({ pathname }) => pathname.includes('/trypane/') || pathname.endsWith('/trypane-host.mjs')));

  await page.getByLabel('Detail platform').selectOption('go');
  await page.getByLabel('Detail platform').selectOption('pcre2');
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  assert.equal(new URL(await page.evaluate(() => window.copiedLink)).searchParams.get('trypane-pcre2'), '0');

  url.searchParams.set('trypane-pcre2', '1');
  await page.goto(url.href);
  await pane.waitFor();
  assert.deepEqual(errors, []);
  console.log('PCRE2 Regex parity: ' + checks.length + ' checks across ' + catalog.length + ' catalog patterns and edge cases; default, limits, and fallback verified.');
} finally {
  await browser.close();
}
