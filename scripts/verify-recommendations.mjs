import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { jobs } from '../site/src/lib/decision-data.mjs';
import { decide, decisionSummaryHtml } from '../site/src/lib/decisions.mjs';
import { readCatalog } from '../site/src/lib/catalog.mjs';

const dist = process.argv[2] ?? 'site/dist';
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
const dataset = JSON.parse(read('data/recommendations.json'));
const { providers } = readCatalog(JSON.parse(fs.readFileSync(new URL('../site/src/data/providers.json', import.meta.url))));
const fields = (record, required, optional = []) => {
  for (const key of required) assert.ok(Object.hasOwn(record, key), `Missing public field ${key}`);
  for (const key of Object.keys(record)) assert.ok(required.includes(key) || optional.includes(key), `Unexpected public field ${key}`);
};
const claimFields = ['status', 'verified_at', 'review_after', 'url'];

fields(dataset, ['schema_version', 'jobs']);
assert.equal(dataset.schema_version, 1);
assert.deepEqual(dataset.jobs.map(job => job.id), jobs.map(job => job.id));

for (const job of dataset.jobs) {
  fields(job, ['id', 'title', 'description', 'requirements', 'disqualifiers', 'limits', 'measurementLimits', 'updated', 'url', 'options'],
    ['costExample', 'additionalCostExamples', 'evidenceRequirements', 'compareCosts']);
  assert.ok(job.disqualifiers?.trim(), 'Missing guide disqualifiers');
  assert.equal(job.url, `/jobs/${job.id}/`);
  const html = read(`${job.url.slice(1)}index.html`);
  assert.match(html, /id="job-summary"/);
  assert.ok(html.indexOf('id="job-summary"') < html.indexOf('id="job-options"'));
  assert.ok(html.includes(decisionSummaryHtml(decide(job))));
  const md = read(`${job.url.slice(1)}index.md`);
  const decision = decide(job);
  for (const option of decision.options.filter(option => option.when)) {
    assert.ok(md.includes(option.when), 'Markdown preserves the conditional pick');
  }
  assert.ok(read('jobs/index.html').includes(`href="${job.url}"`));
  assert.ok(read('sitemap.xml').includes(`<loc>https://agentinfraindex.com${job.url}</loc><lastmod>${job.updated}</lastmod>`));
  for (const page of ['pricing/index.html', 'compare/index.html']) {
    assert.ok(read(page).includes(`href="${job.url}"`), `${page} links task guide`);
  }
  for (const option of job.options) {
    for (const category of providers.find(provider => provider.id === option.id).coverage.categories) {
      assert.ok(read(`c/${category}/index.html`).includes(`href="${job.url}"`), `${category} links task guide`);
    }
    for (const page of [`p/${option.id}/index.html`, `p/${option.id}/pricing/index.html`]) {
      assert.ok(read(page).includes(`href="${job.url}"`), `${page} links task guide`);
    }
    fields(option, ['id', 'name', 'when', 'guide', 'freeAccess', 'batch'], ['pricing']);
    fields(option.guide, claimFields);
    fields(option.freeAccess, [...claimFields, 'value', 'scope', 'sources'], ['condition']);
    if (option.pricing) fields(option.pricing, claimFields, ['value', 'scope']);
    if (option.batch) {
      fields(option.batch, ['week', 'date', 'samples', 'completed', 'p50', 'referenceErrors', 'method', 'url'], ['stages']);
      if (option.batch.stages) {
        fields(option.batch.stages, ['create_ms', 'exec_ms']);
        for (const stage of Object.values(option.batch.stages)) fields(stage, ['p50', 'p90']);
      }
      assert.match(option.batch.url, /^\/benchmarks\/results\/[a-z0-9/-]+\/$/i);
      assert.ok(fs.existsSync(path.join(dist, option.batch.url.slice(1), 'index.html')), 'Saved result exists');
    }
  }
  for (const cost of [job.costExample, ...(job.additionalCostExamples ?? [])].filter(Boolean)) {
    fields(cost, ['vcpus', 'memory_gib', 'billed_seconds', 'usd_per_vcpu_hour', 'usd_per_gib_hour',
      'billing_source', 'provider', 'source', 'verified_at', 'review_after', 'status', 'pricing_review_after'], ['billing_note']);
  }
}
console.log(`Verified ${dataset.jobs.length} task guides and their allowlisted public decision inputs.`);
