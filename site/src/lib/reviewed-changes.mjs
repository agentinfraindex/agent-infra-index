// Editorial acceptance is explicit. Source diffs and unknown entry types never
// become published provider news merely because a collection/build succeeded.
const providerKinds = new Set(['pricing_clarification', 'provider_change']);
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const source = value => {
  try {
    const url = new URL(value.url);
    return !!value.label?.trim() && url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};

export function weekStart(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}

export function reviewedChanges(entries, asOf = new Date()) {
  const today = asOf.toISOString().slice(0, 10);
  const published = entries.filter(c => day(c.date) && c.date <= today);
  const providers = published.filter(c => providerKinds.has(c.kind)
    && c.provider && c.provider !== '(all)' && c.title && c.change
    && /^\/p\/[a-z0-9-]+\/#pricing-availability$/.test(c.url)
    && c.review?.status === 'accepted' && day(c.review.reviewed_at)
    && c.review.reviewed_at <= c.date
    && Array.isArray(c.review.sources) && c.review.sources.length > 0
    && c.review.sources.every(source))
    .sort((a, b) => b.date.localeCompare(a.date) || a.provider.localeCompare(b.provider));
  const weeks = [];
  for (const note of providers) {
    const start = weekStart(note.date);
    if (weeks.at(-1)?.start !== start) weeks.push({ start, notes: [] });
    weeks.at(-1).notes.push(note);
  }
  return {
    providers, weeks, week: weekStart(today),
    current: providers.filter(c => weekStart(c.date) === weekStart(today)),
    index: published.filter(c => c.kind === 'index_update' && c.provider === '(all)')
      .sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export const changeLabel = kind => kind === 'provider_change' ? 'Provider change' : 'Pricing clarification';
export const formatDate = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
