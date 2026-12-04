import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadSnapshots, latestProviderSnapshot, snapshotSlug } from '../../site/src/lib/benchmark-snapshots.mjs';
import { providerResults, providerResultsPages, independence } from '../../site/src/lib/provider-results.mjs';
import { badgeSnippets } from '../../site/src/lib/badges.mjs';
import { testSchedule } from '../../site/src/lib/test-schedule.mjs';
import { browserUseW48, browserUseSamples } from './fixtures/browser-use-w48.mjs';

const snapshots = loadSnapshots();
test('provider pages admit only saved public providers, select the latest batch, and retain every measured week', () => {
  const original = structuredClone(snapshots);
  assert.deepEqual(providerResultsPages([]), []);
  assert.ok(providerResults('browser-use-cloud', snapshots));
  assert.equal(providerResults('cloudbrowser', snapshots), null);
  const pages = providerResultsPages(snapshots);
  assert.equal(pages.length, new Set(snapshots.map(s => s.provider.slug)).size);
  for (const page of pages) {
    assert.equal(page.snapshot, latestProviderSnapshot(page.slug, snapshots));
    assert.deepEqual(page, providerResults(page.slug, [...snapshots].reverse()));
    assert.deepEqual(page.weeks, [...new Set(snapshots.filter(s => s.provider.slug === page.slug).map(s => s.week))].sort().reverse());
    assert.equal(page.schedule.next_due, testSchedule[page.snapshot.provider.id].next_due);
    assert.equal(page.badge.data.recorded, page.recorded);
    assert.equal(page.badge.data.successful, page.completed);
    assert.equal(new URL(badgeSnippets(page.slug, page.badge).link).pathname, page.path);
    assert.ok(page.citation.includes(snapshotSlug(page.snapshot)));
    assert.ok(page.summaryCsv.includes(page.snapshot.result.date));
    assert.ok(page.summaryCsv.includes(page.jsonUrl));
    assert.equal(page.summaryCsv.trim().split('\n').length, 2);
    assert.equal(page.preview.width, 1200);
    assert.equal(page.preview.height, 675);
  }
  assert.deepEqual(snapshots, original);
});

test('provider results do not pool revisions or discard newer failures and reference errors', () => {
  const older = browserUseW48(browserUseSamples);
  const failed = browserUseW48([{ ok: false, error_kind: 'reference', total_ms: 99999 }], '2026-11-24T06:00:00Z');
  const page = providerResults('browser-use-cloud', [older, failed]);
  assert.equal(page.snapshot, failed);
  assert.equal(page.completed, 0);
  assert.equal(page.recorded, 1);
  assert.equal(page.badge.data.median, null);
  assert.equal(page.badge.data.referenceErrors, 1);
  assert.match(page.summaryCsv, /reference/);
  assert.match(page.citation, /0 of 1 samples completed/);
  assert.deepEqual(page.weeks, ['2026-W48']);
});

test('provider route renders the saved Browser Use result and isolated mixed, empty and failed batches', async () => {
  const root = fileURLToPath(new URL('../../site/', import.meta.url));
  const resolve = createRequire(new URL('../../site/package.json', import.meta.url)).resolve;
  const { getViteConfig } = await import(resolve('astro/config'));
  const { createServer } = await import(resolve('vite'));
  const { experimental_AstroContainer: Container } = await import(resolve('astro/container'));
  const config = await getViteConfig({ root, server: { middlewareMode:true, hmr:false, watch:null }, logLevel:'silent',
    optimizeDeps:{ noDiscovery:true, include:[] } }, { root, logLevel:'silent' })({ mode:'test', command:'serve' });
  const server = await createServer({ ...config, configFile:false });
  try {
    const { default: Page, getStaticPaths } = await server.ssrLoadModule('/src/pages/p/[slug]/results.astro');
    const route = getStaticPaths().find(route => route.params.slug === 'browser-use-cloud');
    assert.ok(route);
    assert.deepEqual(route.props.page.snapshot, latestProviderSnapshot('browser-use-cloud', snapshots));
    const w48Page = providerResults('browser-use-cloud', snapshots.filter(s => s.week === '2026-W48'));
    const container = await Container.create();
    const savedHtml = await container.renderToString(Page, { request:new Request(w48Page.url), props:{ page:w48Page } });
    assert.ok(savedHtml.includes(independence));
    assert.doesNotMatch(savedHtml, /\b(?:fastest|best|winner|outperforms)\b/i);
    assert.match(savedHtml, /10 of 10 samples completed/);
    assert.match(savedHtml, /Total: median 2\.47 s, p90 3\.24 s/);
    assert.match(savedHtml, /<table\b[\s\S]*?Total<\/th>\s*<td[^>]*>2\.47 s<\/td>\s*<td[^>]*>3\.24 s<\/td>/);
    for (const samples of [browserUseSamples, [], [{ ok:false, error_kind:'reference' }]]) {
      const page = providerResults('browser-use-cloud', [browserUseW48(samples)]);
      const html = await container.renderToString(Page, { request:new Request(page.url), props:{ page } });
      assert.match(html, /Browser Use Cloud results/);
      assert.ok(html.includes(independence));
      assert.ok(html.includes(page.jsonUrl));
      assert.ok(html.includes(page.csvUrl));
      assert.ok(html.includes(page.citation));
      assert.match(html, /Next re-test due[\s\S]*2027-04-01/);
      assert.match(html, /property="og:image:height" content="675"/);
      assert.ok(html.includes(page.preview.url));
      assert.match(html, /2026-W48 · saved results/);
      assert.match(html, /data-copy-badge/);
      if (samples === browserUseSamples) {
        assert.match(html, /0\.60 s[\s\S]*0\.70 s[\s\S]*1\.80 s[\s\S]*2\.00 s/);
        assert.match(html, /reference-site failures, not recorded Browser Use Cloud errors/);
      } else {
        assert.doesNotMatch(html, /<table\b/);
        assert.match(html, /No samples (?:were recorded|completed)/);
      }
      assert.doesNotMatch(html, /\b(?:fastest|best|winner|outperforms)\b/i);
    }
  } finally { await server.close(); }
});
