import { testSchedule } from './test-schedule.mjs';
import { snapshotSlug } from './benchmark-snapshots.mjs';
import { benchmarkCard, cardSlug } from './social-cards.mjs';
import { SITE, publisher } from './seo.mjs';
import { browserLatency } from './browser-latency.mjs';
import { csv } from './csv.mjs';

export const reusePermission = 'Free to use with credit and a link to the week page';
export const reuseUpdated = '2026-11-21';
export const chartWidth = 1200;
export const chartHeight = 675;

// Every saved batch is represented, including revisions. Do not substitute the
// moving latest export or pool timings across workflows, methods or batches.
export function benchmarkReuse(week, snapshots, providersForComparison) {
  const saved = snapshots.filter(s => s.week === week).sort((a, b) =>
    a.provider.name.localeCompare(b.provider.name) || a.result.date.localeCompare(b.result.date) || snapshotSlug(a).localeCompare(snapshotSlug(b)));
  if (!saved.length) return null;
  const dates = saved.map(s => s.result.date).sort();
  const firstDate = dates[0], lastDate = dates.at(-1);
  const temporalCoverage = firstDate === lastDate ? firstDate : `${firstDate}/${lastDate}`;
  const dateLabel = firstDate.slice(0, 10) === lastDate.slice(0, 10)
    ? `${firstDate.slice(0, 10)} UTC` : `${firstDate.slice(0, 10)} to ${lastDate.slice(0, 10)} UTC`;
  const providers = [...new Map(saved.map(s => [s.provider.id, s.provider])).values()];
  const recorded = saved.reduce((n, s) => n + s.result.samples.length, 0);
  const completed = saved.reduce((n, s) => n + s.result.samples.filter(sample => sample.ok).length, 0);
  const url = `${SITE}/benchmarks/weeks/${week}/`;
  const sampleSize = `${recorded} recorded samples across ${saved.length} saved ${saved.length === 1 ? 'batch' : 'batches'} / ${providers.length} measured ${providers.length === 1 ? 'provider' : 'providers'}`;
  const citation = `Agent Infra Index. Saved benchmark results, ${week}. Measured ${dateLabel}; ${sampleSize}. ${url}`;
  const license = `${url}#reuse-permission`;
  const jsonUrl = `/data/benchmarks/weeks/${week}.json`;
  const csvUrl = `/data/benchmarks/weeks/${week}.csv`;
  const card = benchmarkCard(week, saved);
  const chartUrl = `/images/benchmarks/${cardSlug(card)}.png`;
  const limits = [...new Set(saved.map(s => s.method.limits))];
  if (saved.some(s => s.result.samples.some(sample => !sample.ok && sample.error_kind === 'reference'))) {
    limits.push('Reference-page errors are not provider reliability failures.');
  }
  const batchNote = 'Counts include every saved batch, including revisions; they are not pooled timing or provider reliability estimates.';
  const dataset = {
    '@context': 'https://schema.org', '@type': 'Dataset', '@id': `${url}#dataset`,
    name: `Agent Infra Index saved benchmark results — ${week}`, url,
    description: `Measured ${dateLabel}; ${sampleSize}. ${batchNote} ${limits.join(' ')}`,
    temporalCoverage, creator: publisher, license, isAccessibleForFree: true,
    about: providers.map(p => ({ '@type': 'Organization', name: p.name, url: `${SITE}/p/${p.slug}/` })),
    measurementTechnique: [...new Set(saved.map(s => `Method v${s.method.version} (${s.result.kind}): ${s.method.steps.join(' ')} ${s.method.limits}`))],
    variableMeasured: saved.flatMap(s => [
      { '@type': 'PropertyValue', name: `Recorded samples — ${s.provider.name}, ${s.result.date}, method v${s.method.version}`, value: s.result.samples.length, unitText: 'samples' },
      { '@type': 'PropertyValue', name: `Completed samples — ${s.provider.name}, ${s.result.date}, method v${s.method.version}`, value: s.result.samples.filter(sample => sample.ok).length, unitText: 'samples' },
    ]),
    distribution: [
      { '@type': 'DataDownload', name: 'All saved batches and raw samples', encodingFormat: 'application/json', contentUrl: SITE + jsonUrl },
      { '@type': 'DataDownload', name: 'One summary row per saved batch', encodingFormat: 'text/csv', contentUrl: SITE + csvUrl },
    ],
  };
  const data = { schema_version: 1, week, current_test_schedule: Object.fromEntries(providers.map(p => [p.id, testSchedule[p.id]])), temporalCoverage, recorded, completed, citation,
    reuse_permission: reusePermission, license, limits, batch_note: batchNote,
    ...(providersForComparison && { browser_latency: browserLatency(week, snapshots, providersForComparison) }),
    batches: saved.map(s => ({ snapshot_url: `${SITE}/data/benchmarks/snapshots/${snapshotSlug(s)}.json`, ...s })) };
  const metrics = ['create_ms_p50', 'create_ms_p90', 'total_ms_p50', 'total_ms_p90'];
  const summaryCsv = csv(['week', 'provider', 'workload', 'measured_at', 'methodology_version', 'recorded', 'successful', ...metrics, 'error_counts', 'stop_reason', 'snapshot_url'],
    saved.map(s => [week, s.provider.name, s.result.kind, s.result.date, s.method.version, s.result.samples.length,
      s.result.samples.filter(sample => sample.ok).length, ...metrics.map(key => s.result.summary[key]),
      JSON.stringify(s.result.summary.error_counts), s.result.stop_reason ?? '', `${SITE}/data/benchmarks/snapshots/${snapshotSlug(s)}.json`]));
  return { week, url, citation, license, dateLabel, sampleSize, recorded, completed, providers, limits, batchNote,
    jsonUrl, csvUrl, chartUrl, card, dataset, data, summaryCsv };
}
