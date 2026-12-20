import { hasAlternatives } from './catalog.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { loadSnapshots, snapshotSlug, latestProviderSnapshot } from './benchmark-snapshots.mjs';
import { loadBenchmarks, seconds } from './benchmarks.mjs';
import { SITE } from './seo.mjs';
import { readCatalog } from './catalog.mjs';
import { sandboxPickerDataset } from './sandbox-picker.mjs';
import providers from '../../../providers.json' with { type: 'json' };

export const cardWidth = 1200;
export const cardHeight = 630;
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const text = (x, y, value, size = 28, weight = 400, fill = '#1d2a36') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}">${escape(value)}</text>`;
const frame = body => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#faf9f6"/><g font-family="Arial, Helvetica, sans-serif">${text(64, 75, 'AGENT INFRA INDEX', 26, 700)}<rect x="64" y="99" width="64" height="5" fill="#87672d"/>${body}<path d="M64 554H1136" stroke="#d8d8d2"/>${text(64, 600, 'agentinfraindex.com', 24, 700)}${text(820, 600, 'Independent research', 24, 400, '#5d6870')}</g></svg>`;

// Counts describe saved measurement batches, including revisions if a week has
// more than one. Never turn a missing workflow into a zero-success result.
export function benchmarkCard(week, snapshots) {
  const saved = snapshots.filter(snapshot => snapshot.week === week);
  if (!saved.length) return null;
  const groups = ['sandbox', 'browser'].map(kind => {
    const batches = saved.filter(snapshot => snapshot.result.kind === kind);
    return { kind, batches: batches.length, recorded: batches.reduce((n, s) => n + s.result.samples.length, 0),
      completed: batches.reduce((n, s) => n + s.result.samples.filter(sample => sample.ok).length, 0) };
  });
  const versions = [...new Set(saved.map(s => s.method.version))].sort();
  const referenceErrors = saved.flatMap(s => s.result.samples).filter(s => !s.ok && s.error_kind === 'reference').length;
  const limits = referenceErrors && !saved.some(s => s.method.version === 1)
    ? [`${referenceErrors} reference-page ${referenceErrors === 1 ? 'error' : 'errors'}; not provider reliability failures.`, 'Successful-sample timings; defaults differ. Costs unmeasured.']
    : saved.some(s => s.method.version === 1)
    ? ['Small samples; defaults and regions differ. Costs unmeasured.', 'Includes initial v1: cleanup unverified; timing methods differ.']
    : ['Small samples; defaults and regions differ. Costs unmeasured.', 'Successful-sample timings; total excludes teardown. No ranking.'];
  let body = text(64, 165, `Saved benchmarks · ${week}`, 49, 700);
  body += text(64, 211, `Method ${versions.map(v => `v${v}`).join(' / ')} · Dated batches and raw evidence`, 25, 400, '#5d6870');
  groups.forEach((group, i) => {
    const x = 64 + i * 548;
    body += `<rect x="${x}" y="246" width="524" height="192" rx="14" fill="#fff" stroke="#d8d8d2"/>`;
    body += text(x + 28, 288, `${group.kind === 'sandbox' ? 'Sandbox' : 'Browser'} workflow`, 27, 700);
    body += text(x + 28, 349, group.batches ? `${group.completed} / ${group.recorded}` : 'Not measured', group.batches ? 52 : 38, 700);
    body += text(x + 28, 395, group.batches ? `samples completed · ${group.batches} saved ${group.batches === 1 ? 'batch' : 'batches'}` : 'No saved batch for this week', 24, 400, '#5d6870');
  });
  body += limits.map((line, i) => text(64, 484 + i * 38, line, 25, 400, '#5d6870')).join('');
  const alt = `Agent Infra Index saved benchmarks, ${week}. Method ${versions.map(v => `v${v}`).join(' / ')}. ` + groups.map(g => `${g.kind === 'sandbox' ? 'Sandbox' : 'Browser'} workflow: ${g.batches ? `${g.completed} of ${g.recorded} samples completed across ${g.batches} saved measurement batches` : 'not measured this week'}.`).join(' ') + ' ' + limits.join(' ');
  return { key: `benchmarks-${week}`, svg: frame(body), alt, groups };
}

export function homeCard() {
  const body = text(64, 234, 'Infrastructure', 70, 700) + text(64, 318, 'for AI agents.', 70, 700)
    + text(64, 396, 'Source-linked pricing.', 31) + text(64, 441, 'Dated benchmarks. Quarterly refresh.', 31)
    + text(64, 506, 'A little clarity for what comes next.', 25, 400, '#5d6870');
  return { key: 'home', svg: frame(body), mascot: true,
    alt: 'Agent Infra Index. Infrastructure for AI agents. Source-linked pricing, dated benchmarks refreshed quarterly, with Jive the mascot.' };
}

export function alternativesCard(provider) {
  // Text-only preview reuses the existing SVG/PNG renderer. No performance
  // claim or provider ordering is implied by a directory alternatives page.
  const lines = [];
  for (const word of provider.name.split(/\s+/)) {
    if (!lines.length || lines.at(-1).length + word.length + 1 > 34) lines.push(word);
    else lines[lines.length - 1] += ` ${word}`;
  }
  const body = lines.map((line, i) => text(64, 184 + i * 60, line, 50, 700)).join('')
    + text(64, 350, 'Alternatives for AI agents', 44, 700)
    + text(64, 414, 'Other providers in the same categories, alphabetically.', 29)
    + text(64, 465, 'Dated claims. Saved measurements where available.', 29)
    + text(64, 511, 'Read the dates, sample counts and coverage limits.', 25, 400, '#5d6870');
  return { key: `alternatives-${provider.id}`, svg: frame(body),
    alt: `${provider.name} alternatives for AI agents. Other providers in the same categories, alphabetically. Dated claims and saved measurements where available; preserve dates, sample counts and coverage limits.` };
}

export function pricingCard(provider = null) {
  const name = provider?.name ?? 'Agent infrastructure';
  const lines = [];
  for (const word of name.split(/\s+/)) {
    if (!lines.length || lines.at(-1).length + word.length + 1 > 34) lines.push(word);
    else lines[lines.length - 1] += ` ${word}`;
  }
  const body = lines.map((line, i) => text(64, 184 + i * 60, line, 50, 700)).join('')
    + text(64, 350, 'Pricing and free tiers', 44, 700)
    + text(64, 414, 'Saved claims. Independent verification dates.', 29)
    + text(64, 465, 'Plans, allowances, starter credits and trials.', 29)
    + text(64, 511, 'Read the scope and confirm current vendor terms.', 25, 400, '#5d6870');
  return { key: provider ? `pricing-provider-${provider.id}` : 'pricing-hub', svg: frame(body),
    alt: `${name} pricing and free tiers. Saved claims with independent verification dates: plans, allowances, starter credits and trials. Read the scope and confirm current vendor terms.` };
}

export function sandboxPickerCard() {
  const measured = [...new Map(snapshots.filter(snapshot => snapshot.result.kind === 'sandbox')
    .map(snapshot => [snapshot.provider.id, { provider: snapshot.provider.id }])).values()];
  const data = sandboxPickerDataset(catalog.providers, measured);
  const body = text(64, 201, 'Sandbox picker for AI agents', 52, 700)
    + text(64, 276, `${data.coverage.listed} sandboxes · ${data.coverage.measured} measured`, 36)
    + text(64, 329, 'Saved terms with dates', 36)
    + text(64, 408, 'Free access · persistence · GPU · concurrency', 27, 400, '#5d6870')
    + text(64, 455, 'Unknown stays unknown. Filters do not rank.', 27, 400, '#5d6870')
    + text(64, 507, `Page data dated ${data.status_as_of_build} UTC`, 23, 400, '#5d6870');
  return { key: 'sandbox-picker', svg: frame(body),
    alt: `Sandbox picker for AI agents. ${data.coverage.listed} sandboxes, ${data.coverage.measured} measured. Saved terms with dates. Unknown stays unknown; filters do not rank.` };
}

// Choose by measurement date, never by outcome or speed. The hash breaks date
// ties deterministically; no pooling across weeks, workflows or revisions.
export function providerCard(slug, snapshots) {
  const snapshot = latestProviderSnapshot(slug, snapshots);
  if (!snapshot) return null;
  const { result, provider, week, method } = snapshot;
  const data = { week, date: result.date, workflow: result.kind, version: method.version,
    recorded: result.samples.length, successful: result.samples.filter(s => s.ok).length,
    referenceErrors: result.samples.filter(s => !s.ok && s.error_kind === 'reference').length,
    median: result.summary.total_ms_p50 ?? null, p90: result.summary.total_ms_p90 ?? null };
  const workflow = result.kind === 'sandbox' ? 'Sandbox: create, install, hash, write/read' : 'Browser: connect, load, extract, screenshot';
  const reference = `${data.referenceErrors} reference-page errors${data.referenceErrors ? '; no provider reliability rate inferred.' : '.'}`;
  const limits = method.version === 2
    ? ['Small sample; default resources and regions differ. Specific date only.', 'Successful-run total excludes teardown. Costs unmeasured. No ranking.']
    : ['Initial v1: cleanup unverified; timing methods differ. Costs unmeasured.', 'Small sample; default resources and regions differ. Specific date only.'];
  let body = text(64, 167, provider.name, 56, 700)
    + text(64, 211, `${week} · Measured ${result.date.slice(0, 10)} · Method v${method.version}`, 25, 400, '#5d6870')
    + text(64, 250, workflow, 26);
  const values = [[`${data.successful} / ${data.recorded}`, 'successful runs / samples'], [seconds(data.median), 'median total · successful runs'], [seconds(data.p90), 'p90 total · successful runs']];
  values.forEach(([value, label], i) => {
    const x = 64 + i * 365;
    body += `<rect x="${x}" y="277" width="342" height="139" rx="14" fill="#fff" stroke="#d8d8d2"/>`
      + text(x + 20, 342, value, 46, 700) + text(x + 20, 387, label, 21, 400, '#5d6870');
  });
  body += text(64, 459, reference, 25) + limits.map((line, i) => text(64, 496 + i * 32, line, 24, 400, '#5d6870')).join('');
  const alt = `Agent Infra Index. ${provider.name}, ${week}, measured ${result.date.slice(0, 10)}, method v${method.version}. ${workflow}. ${data.successful} successful runs / ${data.recorded} samples. Median total ${seconds(data.median)}; p90 total ${seconds(data.p90)} (successful runs). ${reference} ${limits.join(' ')}`;
  const url = new URL(`/benchmarks/results/${snapshotSlug(snapshot)}/`, SITE);
  url.search = 'utm_source=share&utm_medium=provider&utm_campaign=vendor_share';
  return { key: `provider-${slug}`, svg: frame(body), alt, data, resultUrl: url.href };
}

// Content-addressed URLs avoid showing a prior week's preview after publication.
export const mascotBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>');
export function cardSlug(card) {
  const hash = createHash('sha256').update('social-card-v1').update(card.svg);
  if (card.mascot) hash.update(mascotBytes);
  return `${card.key}-${hash.digest('hex').slice(0, 16)}`;
}
const snapshots = loadSnapshots();
const catalog = readCatalog(providers);
export const socialCards = [homeCard(), ...[...new Set(snapshots.map(s => s.week))].sort().map(week => benchmarkCard(week, snapshots)),
  ...[...new Set(snapshots.map(s => s.provider.slug))].sort().map(slug => providerCard(slug, snapshots)),
  ...catalog.providers.filter(p => !p.coverage.archived && hasAlternatives(p, catalog.providers)).map(alternativesCard),
  pricingCard(), ...catalog.providers.filter(p => !p.coverage.archived).map(pricingCard), sandboxPickerCard()];
const latestWeek = loadBenchmarks()?.week;
export function socialPreview(pathname) {
  const week = pathname === '/benchmarks/' ? latestWeek : /^\/benchmarks\/weeks\/(\d{4}-W\d{2})\/$/.exec(pathname)?.[1];
  const slug = /^\/p\/([a-z0-9-]+)\/$/.exec(pathname)?.[1];
  const alternative = /^\/p\/([a-z0-9-]+)\/alternatives\/$/.exec(pathname)?.[1];
  const pricing = /^\/p\/([a-z0-9-]+)\/pricing\/$/.exec(pathname)?.[1];
  const card = socialCards.find(card => card.key === (pathname === '/sandboxes/picker/' ? 'sandbox-picker' : pathname === '/pricing/' ? 'pricing-hub' : pricing ? `pricing-provider-${pricing}` : alternative ? `alternatives-${alternative}` : slug ? `provider-${slug}` : `benchmarks-${week}`)) ?? socialCards[0];
  return { url: `${SITE}/images/social/${cardSlug(card)}.png`, alt: card.alt, width: cardWidth, height: cardHeight };
}
