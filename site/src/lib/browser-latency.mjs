import { latestProviderSnapshot, snapshotSlug } from './benchmark-snapshots.mjs';
import { SITE } from './seo.mjs';

// Keep method versions separate and select revisions by date, never by their timings.
export function browserLatency(week, snapshots, providers) {
  const browsers = snapshots.filter(s => s.result.kind === 'browser');
  const saved = browsers.filter(s => s.week === week && s.method.version === s.result.methodology_version);
  const names = new Map(providers.filter(p => !p.coverage?.archived && (p.coverage?.categories ?? [p.category]).includes('browser'))
    .map(p => [p.id, p.name]));
  for (const { provider } of saved) names.set(provider.id, provider.name);
  const methods = [...new Set(saved.map(s => s.method.version))].sort();
  return methods.flatMap(version => {
    const cohort = saved.filter(s => s.method.version === version);
    const rows = [...names].map(([provider_id, name]) => {
      const provider = browsers.filter(s => s.provider.id === provider_id);
      const match = cohort.find(s => s.provider.id === provider_id);
      const batch = match && latestProviderSnapshot(match.provider.slug, cohort);
      const empty = { provider_id, name, total_ms_p50: null, total_ms_p90: null };
      if (!batch) {
        if (provider.some(s => s.week === week)) return { ...empty, exclusion_reason: 'different_method', explanation: 'Different method version.' };
        if (provider.length) return { ...empty, exclusion_reason: 'different_week', explanation: 'Measured in another week.' };
        return { ...empty, exclusion_reason: 'unmeasured', explanation: 'No saved browser measurement.' };
      }
      const { samples, summary, date } = batch.result;
      const completed = samples.filter(sample => sample.ok).length;
      const { total_ms_p50, total_ms_p90 } = summary;
      const source = { ...empty, completed, recorded: samples.length, measured_at: date,
        snapshot_url: `${SITE}/data/benchmarks/snapshots/${snapshotSlug(batch)}.json` };
      if (!completed || ![total_ms_p50, total_ms_p90].every(ms => Number.isFinite(ms) && ms >= 0))
        return { ...source, exclusion_reason: 'missing_timings', explanation: 'Successful timing percentiles unavailable.' };
      return { ...source, total_ms_p50, total_ms_p90, exclusion_reason: null };
    }).sort((a, b) => a.name.localeCompare(b.name));
    if (rows.filter(r => !r.exclusion_reason).length < 2) return [];
    return [{ id: `browser-latency-v${version}`, workflow: 'browser', week, methodology_version: version,
      x_field: 'total_ms_p50', y_field: 'total_ms_p90', unit: 'milliseconds', timing_population: 'successful_samples',
      title: 'Median and 90th-percentile browser times', json_url: `/data/benchmarks/weeks/${week}.json`,
      summary: `${week} · Method v${version}. Total workflow time in seconds for successful samples in each provider’s latest batch that week.`,
      limits: 'Small samples. Default resources and regions differ. ' + (version === 2 ? 'Total excludes teardown.' : 'Cleanup was unverified.'),
      rows }];
  });
}
