import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { platforms, recipes } from '../../../tools/date-time/wwwroot/recipes.mjs';

const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright');
const executablePath = process.env.CODEFOLIO_CHROMIUM_EXECUTABLE;
const useWebKit = process.env.CODEFOLIO_TEST_BROWSER === 'webkit';
const browser = useWebKit ? await webkit.launch() : await chromium.launch(executablePath ? {
  executablePath, args: ['--single-process', '--no-zygote', '--no-sandbox'],
} : {});

try {
  const page = await browser.newPage(useWebKit ? devices['iPhone 13'] : { viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(40_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const trace = window.dateTrace = { requested: [], hold: false, stopped: 0 };
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.url = new URL(url, location.href);
        trace.requested.push(this.url.href);
      }
      postMessage(message, ...rest) {
        if (trace.hold && /\/trypane\/date-/.test(this.url.pathname)) {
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
  });

  const root = new URL(process.argv[2]);
  const url = new URL('date-time/?recipe=utc-to-toronto&platform=javascript', root);
  await page.goto(url.href);
  const input = page.getByLabel('Input', { exact: true });
  const recipePicker = page.getByLabel('Recipe', { exact: true });
  const platformPicker = page.getByLabel('Platform', { exact: true });
  const run = page.getByRole('button', { name: 'Run', exact: true });
  const status = page.locator('#topic-status');
  const output = page.locator('#topic-output');
  const ready = () => status.getByText('Result ready.', { exact: true }).waitFor();

  assert.deepEqual(await page.evaluate(() => window.dateTrace.requested), []);
  await run.click();
  await ready();
  assert.equal(await output.textContent(), recipes.find(r => r.id === 'utc-to-toronto').examples[0].output);

  const samples = [
    ...recipes.flatMap(recipe => recipe.examples.map(({ input, output }) => ({ recipe: recipe.id, input, output }))),
    ...[
      ['2026-03-08T06:59:59Z', '2026-03-08T01:59:59-05:00'],
      ['2026-03-08T07:00:00Z', '2026-03-08T03:00:00-04:00'],
      ['2026-11-01T05:59:59Z', '2026-11-01T01:59:59-04:00'],
      ['2026-11-01T06:00:00Z', '2026-11-01T01:00:00-05:00'],
      ['1970-01-01T00:00:00Z', '1969-12-31T19:00:00-05:00'],
      ['1969-12-31T23:59:59Z', null],
      ['2026-07-01T12:00:00+00:00', null],
    ].map(([input, output]) => ({ recipe: 'utc-to-toronto', input, output })),
    { recipe: 'format-date', input: '0000-01-01T00:00:00Z', output: null },
    { recipe: 'format-date', input: '2026-12-31T24:00:00Z', output: null },
    { recipe: 'parse-date', input: ' 01/01/2000 ', output: '2000-01-01' },
    { recipe: 'parse-date', input: '31/02/2026', output: null },
  ];
  const zoneFixture = new URL('date-time/tokyo-test.tzif', root);
  // Tokyo's TZif data from the Go 1.26.11 SDK, provided only by the test.
  await page.route(zoneFixture.href, route => route.fulfill({
    contentType: 'application/octet-stream',
    body: Buffer.from('VFppZjIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAEAAAAAAAAAVFppZjIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJAAAAAwAAAAz/////ZcKkcP/////XPgJw/////9ftWfD/////2Pj6cP/////ZzTvw/////9sHAPD/////260d8P/////c5uLw/////92M//ACAQIBAgECAQIAAIMDAAAAAIygAQQAAH6QAAhMTVQASkRUAEpTVAAKSlNULTkK', 'base64'),
  }));
  const result = await page.evaluate(async ({ engines, samples, zoneFixture }) => {
    const { createRunner } = await import(new URL('../regex/runner.mjs?v=date-topics-1', location.href));
    const { validInputShape } = await import(new URL('./recipes.mjs?v=date-topics-1', location.href));
    const { runDate, createDateRunner } = await import(new URL('./trypane-date.mjs', location.href));
    const fallback = new URL('./date-worker.mjs?v=xpath-1', location.href);
    const tokyo = createDateRunner('Asia/Tokyo', zoneFixture);
    const rows = [], alternate = [];
    for (const platform of engines) {
      const previous = createRunner(platform, fallback);
      for (const { recipe, input, output } of samples) {
        const text = input.trim();
        const operation = recipe === 'utc-to-toronto' ? 'utc-to-zone' : recipe;
        rows.push({ platform, recipe, input, output, previous: await previous(recipe, text),
          packaged: !validInputShape(recipe, text) ? { status: 'invalid' } : await runDate(platform, operation, text) });
      }
      alternate.push([platform, await tokyo(platform, 'utc-to-zone', '2026-01-01T02:30:00Z')]);
    }
    return { rows, alternate,
      invalidShape: await runDate('javascript', 'format-date', '2026-12-31T23:59:59Z\n'),
      unsupported: await runDate('javascript', 'unsupported', '2026-12-31T23:59:59Z') };
  }, { engines: Object.keys(platforms), samples, zoneFixture: zoneFixture.href });
  assert.equal(result.rows.length, samples.length * Object.keys(platforms).length);
  for (const row of result.rows) {
    // Keep the existing Python treatment of ISO 24:00 as the next midnight.
    const output = row.platform === 'python' && row.input === '2026-12-31T24:00:00Z' ? '2027-01-01' : row.output;
    const expected = output === null ? { status: 'invalid' } : { status: 'ok', output };
    assert.deepEqual(row.previous, expected, row.platform + ' / ' + row.recipe + ' baseline');
    assert.deepEqual(row.packaged, expected, row.platform + ' / ' + row.recipe + ' / ' + row.input);
  }
  for (const [platform, actual] of result.alternate) {
    assert.deepEqual(actual, { status: 'ok', output: '2026-01-01T11:30:00+09:00' }, platform + ' configurable zone');
  }
  assert.deepEqual(result.invalidShape, { status: 'invalid' });
  assert.deepEqual(result.unsupported, { status: 'invalid' });
  const requested = await page.evaluate(() => window.dateTrace.requested);
  for (const platform of Object.keys(platforms)) {
    assert(requested.some(uri => {
      const parsed = new URL(uri);
      return /\/trypane\/date-[a-f0-9]{40}\/date-worker\.mjs$/.test(parsed.pathname)
        && parsed.searchParams.get('platform') === platform;
    }), platform + ' must use the packaged worker');
  }

  // Replacing the input aborts the active worker and ignores the superseded result.
  await page.evaluate(() => { window.dateTrace.hold = true; });
  await run.click();
  await page.waitForFunction(() => !window.dateTrace.hold);
  await input.fill('2026-03-08T07:00:00Z');
  await page.waitForFunction(() => window.dateTrace.stopped === 1);
  assert.equal(await output.isVisible(), false);
  await run.click();
  await ready();
  assert.equal(await output.textContent(), '2026-03-08T03:00:00-04:00');

  await recipePicker.selectOption('parse-date');
  await platformPicker.selectOption('go');
  const previous = page.getByRole('link', { name: 'Use the previous Date & Time runner' });
  const link = new URL(await previous.getAttribute('href'));
  assert.equal(link.searchParams.get('platform'), 'go');
  assert.equal(link.searchParams.get('recipe'), 'parse-date');
  await previous.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-date'), '0');
  await page.getByLabel('Load example', { exact: true }).selectOption('1');
  assert.equal(await input.inputValue(), '29/02/2024');
  await run.click();
  await ready();
  assert.equal(await output.textContent(), '2024-02-29');
  assert((await page.evaluate(() => window.dateTrace.requested)).every(uri => !uri.includes('/trypane/')));
  assert.deepEqual(errors, []);
  console.log((useWebKit ? 'WebKit' : 'Chromium') + ': ' + result.rows.length +
    ' Date & Time comparisons; alternate timezone, cancellation, and fallback passed.');
} finally {
  await browser.close();
}
