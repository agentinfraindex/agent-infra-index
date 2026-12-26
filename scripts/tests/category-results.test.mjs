import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadSnapshots, latestProviderSnapshot, snapshotSlug, makeSnapshot } from '../../site/src/lib/benchmark-snapshots.mjs';
import { seconds } from '../../site/src/lib/benchmarks.mjs';
import { categoryResults, categoryResultsBoards, boardLimits, boardEmbedSnippets } from '../../site/src/lib/category-results.mjs';
import { browserUseW48, browserUseSamples } from './fixtures/browser-use-w48.mjs';
import { testSchedule } from '../../site/src/lib/test-schedule.mjs';

const snapshots = loadSnapshots();
const literal = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
test('category boards include one latest saved row per workflow/provider with exact values and dates', () => {
  const before = structuredClone(snapshots);
  assert.deepEqual(categoryResultsBoards([]), []);
  assert.equal(categoryResults('memory', snapshots), null);
  for (const board of categoryResultsBoards(snapshots)) {
    const saved = snapshots.filter(s => s.result.kind === board.kind);
    assert.equal(board.rows.length, new Set(saved.map(s => s.provider.id)).size);
    assert.deepEqual(board.rows.map(row => row.name), board.rows.map(row => row.name).sort((a,b) => a.localeCompare(b)));
    assert.deepEqual(categoryResults(board.slug, [...snapshots].reverse()), board);
    for (const row of board.rows) {
      const s = latestProviderSnapshot(row.provider, saved);
      assert.equal(row.measured_at, s.result.date);
      assert.equal(row.week, s.week);
      assert.equal(row.method_version, s.method.version);
      assert.equal(row.completed, s.result.samples.filter(sample => sample.ok).length);
      assert.equal(row.recorded, s.result.samples.length);
      for (const metric of ['total_ms_p50', 'total_ms_p90', 'create_ms_p50']) {
        assert.equal(row[metric], s.result.summary[metric] ?? null);
        if (Number.isFinite(row[metric])) assert.ok(board.summaryCsv.includes(String(row[metric])));
      }
      assert.deepEqual(row.error_counts, s.result.summary.error_counts);
      assert.deepEqual(row.method_steps, s.method.steps);
      assert.equal(row.limits, s.method.limits);
      assert.equal(row.next_retest_due, testSchedule[row.provider].next_due);
      assert.ok(row.snapshot_url.endsWith(snapshotSlug(s) + '.json'));
      assert.ok(board.citation.includes(`${row.measured_at}, method v${row.method_version}, ${row.completed}/${row.recorded} completed, total p50 ${seconds(row.total_ms_p50)}, p90 ${seconds(row.total_ms_p90)}`));
      for (const key of ['total_ms_p50', 'total_ms_p90', 'create_ms_p50']) {
        if (!Number.isFinite(row[key])) continue;
        assert.doesNotMatch(board.citation, new RegExp(literal(row[key])));
        if (key !== 'create_ms_p50') {
          assert.ok(board.svg.includes(seconds(row[key])));
          assert.doesNotMatch(board.svg, new RegExp(literal(row[key])));
        }
      }
    }
    assert.doesNotMatch(board.svg, /\b(?:fastest|best|winner|outperforms|rank|ranked)\b/i);
    assert.equal(board.preview.width, 1200);
    assert.equal(board.preview.height, 675);
  }
  const browsers = categoryResults('browsers', snapshots);
  assert.equal(browsers.rows.length, 7);
  assert.equal(categoryResults('sandboxes', snapshots).rows.length, 4);
  assert.match(browsers.dateNote, /2026-10-20 to 2026-11-23 UTC; weeks differ/);
  assert.equal(browsers.rows.find(row => row.provider === 'solari').completed, 9);
  assert.equal(browsers.rows.find(row => row.provider === 'solari').error_counts.reference, 1);
  assert.match(browsers.svg, /Solari: 1 reference-page error/);
  assert.ok(!browsers.rows.some(row => row.provider === 'cloudbrowser'));
  assert.deepEqual(snapshots, before);
});

test('chart metadata is returned on each board and stays out of the public JSON', () => {
  for (const board of categoryResultsBoards(snapshots)) {
    assert.match(board.svg, /^<svg/);
    assert.match(board.chartUrl, /-([0-9a-f]{16})\.png$/);
    assert.equal(board.embedChartUrl, `/images/benchmarks/board-${board.slug}.png`);
    assert.equal(board.preview.url, new URL(board.chartUrl, board.url).href);
    assert.equal(board.preview.alt, board.alt);
    assert.deepEqual(Object.keys(board.data).sort(), [
      'schema_version', 'workflow', 'title', 'url', 'temporalCoverage', 'date_note',
      'limits', 'citation', 'reuse_permission', 'license', 'rows',
    ].sort());
  }
});

test('boards retain newer failed batches, empty samples, method versions and workflow boundaries', () => {
  const older = browserUseW48(browserUseSamples);
  const failed = browserUseW48([{ ok:false, error_kind:'reference', total_ms:99999 }], '2026-11-24T06:00:00Z');
  const row = categoryResults('browsers', [older, failed]).rows[0];
  assert.equal(row.completed, 0); assert.equal(row.recorded, 1);
  assert.equal(row.total_ms_p50, null); assert.equal(row.total_ms_p90, null);
  assert.equal(row.error_counts.reference, 1);
  assert.equal(seconds(row.total_ms_p50), '—');
  assert.equal(categoryResults('browsers', [browserUseW48([])]).rows[0].recorded, 0);
  const initial = structuredClone(older); initial.method.version = 1; initial.result.methodology_version = 1;
  assert.equal(categoryResults('browsers', [initial]).rows[0].method_version, 1);
  const otherWorkflow = structuredClone(failed); otherWorkflow.result.kind = 'sandbox';
  assert.equal(categoryResults('browsers', [older, otherWorkflow]).rows[0].measured_at, older.result.date);
  assert.equal(categoryResults('sandboxes', [older, otherWorkflow]).rows[0].measured_at, otherWorkflow.result.date);
});

test('future saved weeks automatically refresh rows, downloads, citations and charts without mutating evidence', () => {
  const future = makeSnapshot('2026-W49', { provider:'browser-use-cloud', slug:'browser-use-cloud', name:'Browser Use Cloud', caveat:'Synthetic offline fixture.',
    kind:'browser', methodology_version:2, date:'2026-11-30T00:45:00Z', samples:browserUseSamples });
  const previous = categoryResults('browsers', snapshots);
  const next = categoryResults('browsers', [...snapshots, future]);
  assert.equal(next.rows.length, previous.rows.length);
  assert.equal(next.rows.find(row => row.provider === 'browser-use-cloud').week, '2026-W49');
  assert.match(next.citation, /2026-W49/);
  assert.notEqual(next.chartUrl, previous.chartUrl);
  assert.equal(next.embedChartUrl, previous.embedChartUrl);
  assert.equal(boardEmbedSnippets(next).image, boardEmbedSnippets(previous).image);
  assert.match(boardEmbedSnippets(next).html, /2026-10-20 to 2026-11-30/);
  assert.doesNotMatch(boardEmbedSnippets(next).html, /2026-10-20 to 2026-11-23/);
  assert.notEqual(next.summaryCsv, previous.summaryCsv);
  assert.equal(next.dataset.temporalCoverage.split('/').at(-1), future.result.date);
  assert.equal(next.data.rows.find(row => row.provider === 'browser-use-cloud').total_ms_p50, future.result.summary.total_ms_p50);
  assert.deepEqual(next.rows.filter(row => row.provider !== 'browser-use-cloud'), previous.rows.filter(row => row.provider !== 'browser-use-cloud'));
});

test('real board route renders readable seconds while retaining exact machine-readable values', async () => {
  const root = fileURLToPath(new URL('../../site/', import.meta.url));
  const resolve = createRequire(new URL('../../site/package.json', import.meta.url)).resolve;
  const { getViteConfig } = await import(resolve('astro/config'));
  const { createServer } = await import(resolve('vite'));
  const { experimental_AstroContainer: Container } = await import(resolve('astro/container'));
  const config = await getViteConfig({ root, server:{ middlewareMode:true, hmr:false, watch:null }, logLevel:'silent', optimizeDeps:{ noDiscovery:true, include:[] } }, { root, logLevel:'silent' })({ mode:'test', command:'serve' });
  const server = await createServer({ ...config, configFile:false });
  try {
    const { default: Page, getStaticPaths } = await server.ssrLoadModule('/src/pages/benchmarks/[board].astro');
    assert.deepEqual(getStaticPaths().map(route => route.params.board), ['browsers', 'sandboxes']);
    const container = await Container.create();
    const boards = [...categoryResultsBoards(snapshots), categoryResults('browsers', [browserUseW48([{ ok:false, error_kind:'reference' }])])];
    for (const board of boards) {
      const html = await container.renderToString(Page, { request:new Request(board.url), props:{ board } });
      const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, json]) => JSON.parse(json));
      assert.deepEqual(schemas.find(s => s['@type'] === 'Dataset'), board.dataset);
      assert.doesNotMatch(html, /\b(?:fastest|best|winner|outperforms|rank|ranked)\b/i);
      assert.ok(html.includes(boardLimits));
      assert.ok(html.includes(board.dateNote));
      assert.match(html, /data-copy-citation/);
      assert.match(html, /Embed this board/);
      assert.equal((html.match(/data-copy-board=/g) ?? []).length, 2);
      assert.ok(html.includes(board.embedChartUrl));
      assert.match(html, /id="board-limits"/);
      for (const row of board.rows) {
        assert.ok(html.includes(row.results_url));
        assert.ok(html.includes(row.snapshot_url));
        const renderedRow = html.match(new RegExp(`<tr data-board-provider="${row.provider}"[^>]*>([\\s\\S]*?)</tr>`))?.[1];
        assert.ok(renderedRow, `Missing ${row.provider} row`);
        for (const key of ['total_ms_p50', 'total_ms_p90', 'create_ms_p50']) {
          assert.ok(renderedRow.includes(seconds(row[key])));
          if (Number.isFinite(row[key])) assert.doesNotMatch(renderedRow, new RegExp(literal(row[key])));
        }
        assert.ok(html.includes(`total p50 ${seconds(row.total_ms_p50)}, p90 ${seconds(row.total_ms_p90)}`));
        if (row.error_counts.reference) assert.match(html, /1 reference-page error/);
      }
    }
  } finally { await server.close(); }
});

test('board embeds carry absolute stable URLs, dated credit and current-data limits without ranking claims', () => {
  for (const board of categoryResultsBoards(snapshots)) {
    const snippets = boardEmbedSnippets(board);
    assert.equal(snippets.image, `https://agent-infra-index.pages.dev/images/benchmarks/board-${board.slug}.png`);
    for (const format of ['html', 'markdown']) {
      assert.ok(snippets[format].includes(board.dateNote));
      assert.ok(snippets[format].includes(board.url + '#board-limits'));
      assert.ok(snippets[format].includes(board.url + '#saved-sources'));
      assert.match(snippets[format], /Agent Infra Index/);
      assert.match(snippets[format], /At copy time:/);
      assert.match(snippets[format], /Chart updates with new saved batches/);
      assert.doesNotMatch(snippets[format], /\b(?:fastest|best|winner|outperforms|rank|ranked)\b/i);
    }
    assert.match(snippets.html, /width="1200" height="675" style="max-width:100%;height:auto"/);
    const escaped = boardEmbedSnippets({ ...board, title:'Browser <test> & "quotes"' });
    assert.doesNotMatch(escaped.html, /<test>/);
    assert.match(escaped.html, /&lt;test&gt; &amp; &quot;quotes&quot;/);
  }
});

test('home and provider share kits render both boards and a single signup per page with saved evidence', async () => {
  const root = fileURLToPath(new URL('../../site/', import.meta.url));
  const resolve = createRequire(new URL('../../site/package.json', import.meta.url)).resolve;
  const { getViteConfig } = await import(resolve('astro/config'));
  const { createServer } = await import(resolve('vite'));
  const { experimental_AstroContainer: Container } = await import(resolve('astro/container'));
  const config = await getViteConfig({ root, server:{ middlewareMode:true, hmr:false, watch:null }, logLevel:'silent', optimizeDeps:{ noDiscovery:true, include:[] } }, { root, logLevel:'silent' })({ mode:'test', command:'serve' });
  const server = await createServer({ ...config, configFile:false });
  try {
    const container = await Container.create();
    const { default: Home } = await server.ssrLoadModule('/src/pages/index.astro');
    const home = await container.renderToString(Home, { request:new Request('https://agentinfraindex.com/') });
    assert.equal((home.match(/data-public-subscribe-link/g) ?? []).length, 1);
    assert.equal((home.match(/id="newsletter"/g) ?? []).length, 1);
    assert.match(home, /Browser and sandbox results/);
    assert.match(home, /Get the Tuesday brief/);
    assert.match(home, /Agent Infra Free-Tier Cheat Sheet/);
    const field = home.match(/<section class="latest-field"[\s\S]*?<\/section>/)?.[0];
    assert.ok(field);
    assert.ok(home.indexOf('id="home-task"') < home.indexOf('id="newsletter"'));
    assert.ok(home.indexOf('id="newsletter"') < home.indexOf('id="shortcuts-heading"'));
    assert.ok(home.indexOf('id="shortcuts-heading"') < home.indexOf('class="latest-field"'));
    assert.doesNotMatch(field, /\b(?:fastest|best|winner|outperforms|rank|ranked)\b/i);
    for (const board of categoryResultsBoards(snapshots)) {
      assert.ok(field.includes(board.chartUrl)); assert.ok(field.includes(board.dateNote));
      assert.ok(field.includes(boardLimits)); assert.ok(field.includes(`href="${board.path}"`));
    }
    const { default: Page, getStaticPaths } = await server.ssrLoadModule('/src/pages/p/[slug]/results.astro');
    for (const slug of ['browser-use-cloud', 'daytona']) {
      const route = getStaticPaths().find(route => route.params.slug === slug);
      const html = await container.renderToString(Page, { request:new Request(route.props.page.url), props:route.props });
      assert.match(html, /Show the whole field/);
      assert.match(html, /data-copy-badge/);
      assert.equal((html.match(/data-copy-board=/g) ?? []).length, 2);
      assert.ok(html.includes(route.props.board.embedChartUrl));
      assert.ok(html.includes(route.props.board.dateNote));
      assert.equal((html.match(/data-public-subscribe-link/g) ?? []).length, 1);
    }
  } finally { await server.close(); }
});
