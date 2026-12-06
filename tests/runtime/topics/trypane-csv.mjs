import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { platforms, recipes } from '../../../tools/csv/wwwroot/recipes.mjs';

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
    const trace = window.csvTrace = { requested: [], hold: false, stopped: 0 };
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.url = new URL(url, location.href);
        trace.requested.push(this.url.href);
      }
      postMessage(message, ...rest) {
        if (trace.hold && /\/trypane\/csv-/.test(this.url.pathname)) {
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
  const url = new URL('csv/?recipe=quoted-commas&platform=javascript', root);
  await page.goto(url.href);
  const input = page.getByLabel('Input', { exact: true });
  const recipePicker = page.getByLabel('Recipe', { exact: true });
  const platformPicker = page.getByLabel('Platform', { exact: true });
  const run = page.getByRole('button', { name: 'Run', exact: true });
  const status = page.locator('#topic-status');
  const output = page.locator('#topic-output');
  const ready = () => status.getByText('Result ready.', { exact: true }).waitFor();

  assert.deepEqual(await page.evaluate(() => window.csvTrace.requested), []);
  await run.click();
  await ready();
  assert.equal(await output.textContent(), recipes.find(r => r.id === 'quoted-commas').examples[0].output);

  const samples = [
    ...recipes.flatMap(recipe => recipe.examples.map(({ input }) => input)),
    '', '\n\n', '""', ',,', 'id,note\n42,"Ari café 🙂"', '\uFEFFid,note\r\n1,"X\r\nY"\r\n2,Z',
    '\uFEFF\uFEFFa,b\r1,2', 'a,b\n\n3,4,5', 'a"b,z', 'a,"quoted"tail', '=A1,<b>literal</b>',
  ];
  const result = await page.evaluate(async ({ engines, samples }) => {
    const { createRunner } = await import(new URL('../regex/runner.mjs?v=xpath-1', location.href));
    const { normalizeCsvInput } = await import(new URL('./recipes.mjs?v=csv-1', location.href));
    const { runCsv } = await import(new URL('./trypane-csv.mjs', location.href));
    const fallback = new URL('./csv-worker.mjs?v=csv-1', location.href);
    const rows = [];
    for (const platform of engines) {
      const previous = createRunner(platform, fallback);
      for (const input of samples) {
        rows.push({ platform, input, previous: await previous('quoted-commas', normalizeCsvInput(input)),
          packaged: await runCsv(platform, input) });
      }
    }
    return { rows, exact: await runCsv('javascript', 'x'.repeat(10000)),
      aboveLimit: await runCsv('javascript', 'x'.repeat(10001)) };
  }, { engines: Object.keys(platforms), samples });
  assert.equal(result.rows.length, samples.length * Object.keys(platforms).length);
  for (const row of result.rows) {
    assert(row.previous.status === 'ok' || row.previous.status === 'invalid', row.platform);
    assert.deepEqual(row.packaged, row.previous, row.platform + ' ' + JSON.stringify(row.input));
  }
  assert.equal(JSON.parse(result.exact.output)[0][0].length, 10_000);
  assert.deepEqual(result.aboveLimit, { status: 'limit' });
  const requested = await page.evaluate(() => window.csvTrace.requested);
  for (const platform of Object.keys(platforms)) {
    assert(requested.some(uri => {
      const parsed = new URL(uri);
      return /\/trypane\/csv-[a-f0-9]{40}\/csv-worker\.mjs$/.test(parsed.pathname)
        && parsed.searchParams.get('platform') === platform;
    }), platform + ' must use the packaged worker');
  }

  // Replacing the input aborts the active worker and ignores the superseded result.
  await page.evaluate(() => { window.csvTrace.hold = true; });
  await run.click();
  await page.waitForFunction(() => !window.csvTrace.hold);
  await input.fill('id,note\n7,new text');
  await page.waitForFunction(() => window.csvTrace.stopped === 1);
  assert.equal(await output.isVisible(), false);
  await run.click();
  await ready();
  assert.deepEqual(JSON.parse(await output.textContent()), [['id', 'note'], ['7', 'new text']]);

  await recipePicker.selectOption('multiline-fields');
  await platformPicker.selectOption('go');
  const previous = page.getByRole('link', { name: 'Use the previous CSV runner' });
  const link = new URL(await previous.getAttribute('href'));
  assert.equal(link.searchParams.get('platform'), 'go');
  assert.equal(link.searchParams.get('recipe'), 'multiline-fields');
  await previous.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-csv'), '0');
  await input.fill('<script>example</script>');
  await run.click();
  await ready();
  assert.deepEqual(JSON.parse(await output.textContent()), [['<script>example</script>']]);
  assert.equal(await output.locator('script').count(), 0);
  assert((await page.evaluate(() => window.csvTrace.requested)).every(uri => !uri.includes('/trypane/')));
  assert.deepEqual(errors, []);
  console.log((useWebKit ? 'WebKit' : 'Chromium') + ': ' + result.rows.length +
    ' CSV comparisons across all recipes and runtimes; limits, cancellation, and fallback passed.');
} finally {
  await browser.close();
}
