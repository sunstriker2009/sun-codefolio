import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { recipes } from '../../../tools/xpath/wwwroot/recipes.mjs';

const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright');
const executablePath = process.env.CODEFOLIO_CHROMIUM_EXECUTABLE;
const useWebKit = process.env.CODEFOLIO_TEST_BROWSER === 'webkit';
const browser = useWebKit ? await webkit.launch() : await chromium.launch(executablePath ? {
  executablePath, args: ['--single-process', '--no-zygote', '--no-sandbox'],
} : {});

try {
  const root = new URL(process.argv[2]);
  const page = await browser.newPage(useWebKit ? devices['iPhone 13'] : { viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(40_000);
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.addInitScript(() => {
    const trace = window.xpathTrace = { requests: [], hold: false, stopped: 0 };
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.url = new URL(url, location.href);
        trace.requests.push(this.url.href);
      }
      postMessage(message, ...rest) {
        if (trace.hold && this.url.pathname.includes('/trypane/xpath-')) {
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

  const url = new URL('xpath/?recipe=namespaced-text&platform=javascript', root);
  await page.goto(url.href);
  const engine = page.getByLabel('Platform', { exact: true });
  const xml = page.getByLabel('XML', { exact: true });
  const query = page.getByLabel('XPath expression', { exact: true });
  const run = page.getByRole('button', { name: 'Run', exact: true });
  const status = page.locator('#xpath-status');
  const output = page.locator('#xpath-output');

  assert(!requests.some(path => path.includes('/trypane/xpath-')));
  await run.click();
  await status.getByText('1 node selected.', { exact: true }).waitFor();
  assert.match(await output.textContent(), /text\nKindred/);
  assert(requests.some(path => /\/trypane\/xpath-[a-f0-9]{40}\/browser\.mjs$/.test(path)));
  assert.deepEqual(await page.evaluate(() => window.xpathTrace.requests), []);

  const samples = [
    ...recipes.map(({ xml, query, namespaces }) => ({ xml, query, bindings: namespaces })),
    { xml: '<r><e>A &amp; B</e></r>', query: 'string(/r/e)' },
    { xml: '<r><e>A</e></r>', query: 'boolean(/r/e)' },
    { xml: '<r/>', query: '/r/missing' },
    { xml: '<r/>', query: 'string(/r/missing)' },
    { xml: '<r>café 🙂 東京</r>', query: '/r/text()' },
    { xml: '<r><!--comment--><?pi value?>text</r>', query: '/r/node()' },
    { xml: '<r><!-- <!DOCTYPE text> --><![CDATA[<!DOCTYPE text>]]></r>', query: '/r/text()' },
    { xml: '<r xml:lang="en"/>', query: '/r/@xml:lang' },
    { xml: '<r xmlns:p="urn:test"><p:x>3</p:x></r>', query: '/r/__proto__:x/text()', bindings: '__proto__=urn:test' },
    { xml: '<r><e></r>', query: '/r' },
    { xml: '<r/>', query: '/r[' },
    { xml: '<r/>', query: '/bad:r' },
    { xml: '<r>' + '<e>row</e>'.repeat(110) + '</r>', query: '/r/e' },
    { xml: '<r><e>' + 'x'.repeat(1300) + '</e></r>', query: '/r/e' },
  ];
  const result = await page.evaluate(async samples => {
    const { createRunner } = await import(new URL('../regex/runner.mjs?v=date-topics-1', location.href));
    const { prepareXPath } = await import(new URL('./recipes.mjs?v=xpath-1', location.href));
    const { evaluateBrowserXPath } = await import(new URL('./browser-xpath.mjs?v=xpath-1', location.href));
    const { runXPath } = await import(new URL('./trypane-xpath.mjs', location.href));
    const worker = new URL('./xpath-worker.mjs?v=xpath-1', location.href);
    const compare = result => result.status === 'nodes'
      ? { status: 'nodes', nodes: result.nodes, truncated: Boolean(result.truncated) }
      : result.status === 'scalar'
        ? { status: 'scalar', kind: result.kind, value: result.value }
        : { status: result.status, message: result.message };
    const rows = [], rejected = [];
    for (const platform of ['javascript', 'csharp', 'python']) {
      const previous = platform === 'javascript' ? null : createRunner(platform, worker);
      for (const { xml, query, bindings = '' } of samples) {
        const input = prepareXPath(xml, query, bindings);
        rows.push({ platform, query,
          previous: compare(previous ? await previous('xpath', JSON.stringify(input)) : evaluateBrowserXPath(input)),
          packaged: compare(await runXPath(platform, input)) });
      }
      rejected.push(await runXPath(platform, { xml: '<!DOCTYPE r><r/>', query: '/r', namespaces: {} }));
      rejected.push(await runXPath(platform, { xml: 'x'.repeat(20_001), query: '/', namespaces: {} }));
    }
    const xml = '<r>' + '<e>'.repeat(95) + '東'.repeat(1500) + '</e>'.repeat(95) + '</r>';
    const bounded = await runXPath('javascript', { xml, query: '//e', namespaces: {} });
    return { rows, rejected, bounded: [bounded.status, bounded.nodes?.length, bounded.truncated] };
  }, samples);
  assert.equal(result.rows.length, samples.length * 3);
  for (const row of result.rows) {
    assert(['nodes', 'scalar', 'invalid'].includes(row.previous.status), row.platform + ' / ' + row.query);
    assert.deepEqual(row.packaged, row.previous, row.platform + ' / ' + row.query);
  }
  for (let i = 0; i < result.rejected.length; i += 2) {
    assert.deepEqual(result.rejected[i], { status: 'invalid', message: 'DOCTYPE declarations are disabled.' });
    assert.deepEqual(result.rejected[i + 1], { status: 'invalid', message: 'Enter XML up to 20,000 characters.' });
  }
  assert.equal(result.bounded[0], 'nodes');
  assert(result.bounded[1] > 0 && result.bounded[1] < 95);
  assert.equal(result.bounded[2], true);

  const started = await page.evaluate(() => window.xpathTrace.requests);
  for (const platform of ['csharp', 'python']) {
    assert(started.some(uri => {
      const parsed = new URL(uri);
      return /\/trypane\/xpath-[a-f0-9]{40}\/xpath-worker\.mjs$/.test(parsed.pathname)
        && parsed.searchParams.get('platform') === platform;
    }), platform + ' must use the packaged worker');
  }
  await engine.selectOption('python');
  await page.evaluate(() => { window.xpathTrace.hold = true; });
  await run.click();
  await page.waitForFunction(() => !window.xpathTrace.hold);
  await query.fill('string(/b:catalog/b:book/b:title)');
  await page.waitForFunction(() => window.xpathTrace.stopped === 1);
  assert.equal(await output.isVisible(), false);
  await run.click();
  await status.getByText('Result · string', { exact: true }).waitFor();
  assert.equal(await output.textContent(), 'Kindred');

  const previous = page.getByRole('link', { name: 'Use the previous XPath runner' });
  const link = new URL(await previous.getAttribute('href'));
  assert.equal(link.searchParams.get('platform'), 'python');
  assert.equal(link.searchParams.get('recipe'), 'namespaced-text');
  requests.length = 0;
  await previous.click();
  assert.equal(new URL(page.url()).searchParams.get('trypane-xpath'), '0');
  await run.click();
  await status.getByText('1 node selected.', { exact: true }).waitFor();
  assert.match(await output.textContent(), /Kindred/);
  assert(!requests.some(path => path.includes('/trypane/xpath-')));

  await xml.fill('<!DOCTYPE r><r/>');
  await run.click();
  await status.getByText('DOCTYPE declarations are disabled.', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log((useWebKit ? 'WebKit' : 'Chromium') + ': ' + result.rows.length +
    ' XPath comparisons; XML restrictions, result bounds, cancellation, and fallback passed.');
} finally { await browser.close(); }
