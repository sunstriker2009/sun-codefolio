import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { platforms, recipes } from '../../../tools/encoding/wwwroot/recipes.mjs';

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
    const trace = window.encodingTrace = { requested: [], hold: false, stopped: 0 };
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.url = new URL(url, location.href);
        trace.requested.push(this.url.href);
      }
      postMessage(message, ...rest) {
        if (trace.hold && /\/trypane\/encoding-/.test(this.url.pathname)) {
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
  const url = new URL('encoding/?recipe=base64-utf8&platform=javascript', root);
  await page.goto(url.href);
  const input = page.getByLabel('Input', { exact: true });
  const recipePicker = page.getByLabel('Recipe', { exact: true });
  const platformPicker = page.getByLabel('Platform', { exact: true });
  const run = page.getByRole('button', { name: 'Run', exact: true });
  const status = page.locator('#topic-status');
  const output = page.locator('#topic-output');
  const ready = () => status.getByText('Result ready.', { exact: true }).waitFor();

  assert.deepEqual(await page.evaluate(() => window.encodingTrace.requested), []);
  await run.click();
  await ready();
  assert.equal(await output.textContent(), recipes.find(r => r.id === 'base64-utf8').examples[0].output);

  const samples = recipes.flatMap(recipe => [
    ...recipe.examples.map(({ input }) => ({ recipe: recipe.id, input })),
    ...['', '🙂 café 東京\n', '\uFEFF\u0000', ' \ud800 ', '<b>literal</b>'].map(input => ({ recipe: recipe.id, input })),
  ]);
  const result = await page.evaluate(async ({ engines, samples }) => {
    const { createRunner } = await import(new URL('../regex/runner.mjs?v=date-topics-1', location.href));
    const { runEncoding } = await import(new URL('./trypane-encoding.mjs', location.href));
    const fallback = new URL('./encoding-worker.mjs?v=xpath-1', location.href);
    const rows = [];
    for (const platform of engines) {
      const previous = createRunner(platform, fallback);
      for (const { recipe, input } of samples) {
        rows.push({ platform, recipe, input, previous: await previous(recipe, input), packaged: await runEncoding(platform, recipe, input) });
      }
    }
    const exact = await runEncoding('javascript', 'url-component', '東'.repeat(10000));
    return {
      rows, exactCount: exact.output?.length,
      aboveLimit: await runEncoding('javascript', 'url-component', 'x'.repeat(10001)),
      unsupported: await runEncoding('javascript', 'unsupported', 'text'),
    };
  }, { engines: Object.keys(platforms), samples });
  assert.equal(result.rows.length, samples.length * Object.keys(platforms).length);
  for (const row of result.rows) {
    assert.equal(row.previous.status, 'ok', row.platform + ' ' + row.recipe);
    assert.deepEqual(row.packaged, row.previous, row.platform + ' ' + row.recipe + ' ' + JSON.stringify(row.input));
  }
  assert.equal(result.exactCount, 90_000);
  assert.deepEqual(result.aboveLimit, { status: 'limit' });
  assert.deepEqual(result.unsupported, { status: 'invalid' });
  const requested = await page.evaluate(() => window.encodingTrace.requested);
  for (const platform of Object.keys(platforms)) {
    assert(requested.some(uri => {
      const parsed = new URL(uri);
      return /\/trypane\/encoding-[a-f0-9]{40}\/encoding-worker\.mjs$/.test(parsed.pathname)
        && parsed.searchParams.get('platform') === platform;
    }), platform + ' must use the packaged worker');
  }

  // Replacing the input aborts the active worker and ignores the superseded result.
  await page.evaluate(() => { window.encodingTrace.hold = true; });
  await run.click();
  await page.waitForFunction(() => !window.encodingTrace.hold);
  await input.fill('new text');
  await page.waitForFunction(() => window.encodingTrace.stopped === 1);
  assert.equal(await output.isVisible(), false);
  await run.click();
  await ready();
  assert.match(await output.textContent(), /Decoded: new text/);

  await recipePicker.selectOption('json-string');
  await platformPicker.selectOption('go');
  const previous = page.getByRole('link', { name: 'Use the previous Encoding runner' });
  const link = new URL(await previous.getAttribute('href'));
  assert.equal(link.searchParams.get('platform'), 'go');
  assert.equal(link.searchParams.get('recipe'), 'json-string');
  await previous.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-encoding'), '0');
  await input.fill('<script>example</script>');
  await run.click();
  await ready();
  assert.equal(JSON.parse(await output.textContent()), '<script>example</script>');
  assert.equal(await output.locator('script').count(), 0);
  assert((await page.evaluate(() => window.encodingTrace.requested)).every(uri => !uri.includes('/trypane/')));
  assert.deepEqual(errors, []);
  console.log((useWebKit ? 'WebKit' : 'Chromium') + ': ' + result.rows.length +
    ' Encoding comparisons across all recipes and runtimes; limits, cancellation, and fallback passed.');
} finally {
  await browser.close();
}
