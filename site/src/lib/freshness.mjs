// Build and measurement timestamps are UTC. Never substitute the build day
// for missing evidence, or a source review for a price confirmation.
const date = value => value?.slice(0, 10);
const latest = values => values.filter(Boolean).map(date).sort().at(-1);
const line = segments => segments.filter(([, value]) => value)
  .map(([label, value]) => `${label} ${date(value)}`).join('; ') || 'No dated evidence available';

export function providerFreshness(provider, schedule, setupDate) {
  const pricing = provider?.claims.pricing;
  return line([
    ['Pricing confirmed', pricing?.verified_at],
    ['Pricing reviewed', !pricing?.verified_at && pricing?.reviewed_at],
    ['recheck due', pricing?.review_after],
    ['benchmark measured', schedule?.last_tested],
    ['setup confirmed', setupDate],
  ]);
}

export function toolFreshness(name, args, data, answer) {
  const { directory, schedule } = data;
  if (name === 'get_provider' || name === 'get_setup_instructions') {
    const provider = directory.providers.find(p => p.id === args.slug);
    return providerFreshness(provider, schedule[args.slug], answer.verified_at);
  }
  const generated = ['Index data generated', directory.status_as_of_build];
  if (answer.board) {
    return line([generated, ['benchmarks measured through', latest(answer.board.rows.map(row => row.measured_at))]]);
  }
  return line([
    generated,
    ['pricing confirmed through', latest(directory.providers.map(p => p.claims.pricing.verified_at))],
    ['benchmarks measured through', latest(Object.values(schedule).map(row => row.last_tested))],
  ]);
}
