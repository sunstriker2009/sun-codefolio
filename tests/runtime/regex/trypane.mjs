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
  await page.goto(new URL('?pattern=signed-integer&trypane=1', regex).href);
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

  await page.getByRole('tab', { name: /Saved test cases/ }).click();
  await page.getByRole('tabpanel', { name: /Saved test cases/ }).waitFor();
  await page.getByRole('tab', { name: 'Try It' }).click();
  assert.equal(await input.inputValue(), '3.5');

  await page.getByLabel('Detail platform').selectOption('javascript');
  assert.equal(await pane.count(), 0);
  assert.equal(await page.locator('#test-button').isVisible(), true);
  assert.equal(new URL(page.url()).searchParams.get('trypane'), '1');
  await page.getByLabel('Detail platform').selectOption('csharp');
  await pane.waitFor();
  assert.equal(await input.inputValue(), '3.5');

  requests.length = 0;
  await page.goto(new URL('?pattern=signed-integer', regex).href);
  assert.equal(await pane.count(), 0);
  assert.equal(await page.locator('#test-button').isVisible(), true);
  assert(!requests.some(path => path.includes('/trypane/')), 'Default Regex requested TryPane');
  assert.deepEqual(errors, []);
  console.log('TryPane opt-in CodeFolio integration passed in Chromium.');
} finally {
  await browser.close();
}
