import { providerCount } from './counts.mjs';
import { seconds, loadWeekBenchmarks, savedCoverageNote } from './benchmarks.mjs';
import { coverageLabels } from '../../../harness/coverage.mjs';
import { SITE } from './seo.mjs';
import type { BenchmarkCoverage, BenchmarkSnapshot, DateInput, Provider } from './types';
import type { DirectoryChange, DiscoveryRelease, DiscoveryWeekSummary } from './types/feed';

type FeedProvider = Pick<Provider, 'id' | 'name'>;
type FeedSnapshot = Pick<BenchmarkSnapshot, 'week' | 'method' | 'result'> & { provider: FeedProvider };

// The public helper currently ignores the week and returns null.
type CoverageNote = (week: string) => string | null;

interface WeekCoverage {
  results: readonly unknown[];
  expected: number;
  unmeasured: readonly Pick<BenchmarkCoverage['unmeasured'][number], 'name' | 'reason'>[];
}

interface FeedOptions {
  now?: Date;
  limit?: number;
  coverageForWeek?: (week: string) => WeekCoverage | null;
  releases?: readonly DiscoveryRelease[];
  discoveryWeeks?: readonly DiscoveryWeekSummary[];
}

interface FeedEntry {
  id: string;
  url: string;
  title: string;
  updated: string;
  summary: string;
}

export const FEED_LIMIT = 100;
export const FEED_URL = `${SITE}/feed.xml`;
// Historical disclosure from the saved week page; never project a later hold
// backwards onto an older week or treat a held provider as a failed sample.
const savedWeekNotes: Partial<Record<string, string>> = {
  '2026-W46': 'Cloudbrowser was held out of W46 pending browser deletion verification. It is excluded from the configured providers and has no benchmark result this week.',
};

const instant = (value: DateInput) => {
  const date = new Date(value);
  if (!Number.isFinite(+date)) throw new Error('Invalid feed date');
  return date.toISOString();
};
const localUrl = (value: unknown) => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) throw new Error('Feed links must be local paths');
  const url = new URL(value, SITE);
  if (url.origin !== SITE) throw new Error('Feed links must be local paths');
  return url.href;
};
const xml = (value: unknown) => String(value)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

export function feedEntries(
  snapshots: readonly FeedSnapshot[],
  changes: readonly DirectoryChange[],
  providers: readonly FeedProvider[],
  { now = new Date(), limit = FEED_LIMIT, coverageForWeek = loadWeekBenchmarks, releases = [], discoveryWeeks = [] }: FeedOptions = {},
) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Invalid feed limit');
  const entries: FeedEntry[] = [];
  for (const week of [...new Set(snapshots.map(s => s.week))].sort()) {
    const saved = snapshots.filter(s => s.week === week).sort((a, b) =>
      a.provider.name.localeCompare(b.provider.name) || a.result.date.localeCompare(b.result.date));
    const summaries = saved.map(({ provider, result, method }) => {
      const passed = result.samples.filter(s => s.ok).length;
      const reference = result.samples.filter(s => !s.ok && s.error_kind === 'reference').length;
      return `${provider.name}: ${passed}/${result.samples.length} completed, total p50 ${seconds(result.summary.total_ms_p50)}, p90 ${seconds(result.summary.total_ms_p90)} (successful samples); measured ${result.date}, method v${method.version}. ${reference} reference-page errors${reference ? '; not provider reliability failures' : ''}. ${method.limits}`;
    });
    const coverage = coverageForWeek(week);
    const coverageNote = coverage ? [
      `${coverage.results.length} of ${coverage.expected} configured providers recorded measurements in ${week}.`,
      ...coverage.unmeasured.map(p => `${p.name}: ${coverageLabels[p.reason]}`),
      'Coverage gaps are not provider failures.',
    ].join(' ') : 'Saved batches retain their original dates and methods; no current allowance is verified.';
    const only = saved.length === 1 ? saved[0] : null;
    const title = only
      ? `${week.slice(5)} results: ${only.provider.name} ${only.result.samples.filter(s => s.ok).length}/${only.result.samples.length}, p50 ${seconds(only.result.summary.total_ms_p50)}`
      : `${week.slice(5)} results: ${providerCount(new Set(saved.map(s => s.provider.id)).size)}, ${saved.length} saved batches`;
    const url = `${SITE}/benchmarks/weeks/${week}/`;
    entries.push({ id: url, url, title, updated: instant(saved.map(s => s.result.date).sort().at(-1)!),
      summary: [...summaries, coverageNote, savedWeekNotes[week], (savedCoverageNote as CoverageNote)(week), 'Compare within a workflow only; no ranking or uptime guarantee.'].filter(Boolean).join(' ') });
  }
  for (const change of changes) {
    // Persisted editorial identity survives copy corrections, reordering and
    // additions. Coverage transactions supply their immutable candidate ID.
    if (!/^[a-z0-9][a-z0-9-]*$/.test(change.id ?? '')) throw new Error('Directory changes require a permanent feed id');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(change.date) || instant(change.date).slice(0, 10) !== change.date) throw new Error('Invalid directory change date');
    const provider = providers.find(p => p.name === change.provider);
    const url = localUrl(change.url ?? (provider ? `/p/${provider.id}/` : '/changes/'));
    const title = change.title ? (change.provider === '(all)' ? change.title : `${change.provider}: ${change.title}`)
      : change.provider === '(all)' ? 'Directory update' : `${change.provider}: directory update`;
    entries.push({ id: `${SITE}/changes/#${change.id}`, url, title,
      updated: instant(change.updated_at ?? change.date), summary: change.change });
  }
  for (const release of releases) {
    entries.push({ id: release.url, url: `${SITE}/discover/#${release.id}`, title: `${release.name} · ${release.headline ?? release.tag}`,
      updated: instant(release.published_at),
      summary: release.review ? `${release.review.change} ${release.review.audience} ${release.review.impact}`
        : `Official release or changelog update. ${release.audience} Recommendation impact has yet to be reviewed.` });
  }
  for (const week of discoveryWeeks) {
    const url = localUrl(week.url);
    entries.push({ id: url, url, title: `What’s new in agent infra · ${week.week}`,
      updated: instant(week.updated), summary: `${week.summary} ${week.limits}` });
  }
  if (new Set(entries.map(e => e.id)).size !== entries.length) throw new Error('Duplicate feed entry id');
  return entries.filter(e => Date.parse(e.updated) <= +now)
    .sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id)).slice(0, limit);
}

export function atomFeed(entries: readonly FeedEntry[]) {
  // An empty feed still has a deterministic date; rebuilds never create news.
  const updated = entries.map(e => e.updated).sort().at(-1) ?? '2026-10-18T00:00:00.000Z';
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <id>${FEED_URL}</id>
  <title>Agent Infra Index — saved results and directory changes</title>
  <subtitle>Dated benchmark evidence and directory updates. Preserve sample counts, methods and coverage limits.</subtitle>
  <updated>${updated}</updated>
  <author><name>Agent Infra Index</name><uri>${SITE}/</uri></author>
  <link rel="self" type="application/atom+xml" href="${FEED_URL}"/>
  <link rel="alternate" type="text/html" href="${SITE}/"/>
${entries.map(e => `  <entry>
    <id>${xml(e.id)}</id>
    <title type="text">${xml(e.title)}</title>
    <updated>${xml(e.updated)}</updated>
    <link rel="alternate" type="text/html" href="${xml(e.url)}"/>
    <summary type="text">${xml(e.summary)}</summary>
  </entry>`).join('\n')}
</feed>
`;
}
