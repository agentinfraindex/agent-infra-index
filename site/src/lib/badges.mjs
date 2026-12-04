import { providerCard } from './social-cards.mjs';
import { seconds } from './benchmarks.mjs';
import { SITE } from './seo.mjs';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

// Reuse the share card's latest immutable published batch, selection and numbers.
export function resultBadge(slug, snapshots) {
  const card = providerCard(slug, snapshots);
  if (!card) return null;
  const { data } = card;
  const value = `${data.week} · ${data.successful}/${data.recorded} · p50 ${seconds(data.median)}`;
  const alt = `Benchmarked by Agent Infra Index: ${value}. Successful-run timing only; ${data.referenceErrors} reference-page errors. Small sample; no ranking. Measured ${data.date.slice(0, 10)}, method v${data.version}. See dated result and limits.`;
  return { slug, value, alt, data, svg: badgeSvg(value, alt) };
}

export function listedBadge(slug) {
  const value = 'listed';
  const alt = 'Listed on Agent Infra Index; listing does not imply benchmark measurement or endorsement.';
  return { slug: `${slug}-listed`, value, alt, svg: badgeSvg(value, alt) };
}

export function badgeSvg(value, alt) {
  const label = 'Agent Infra Index';
  // Fixed monospace glyph width makes sizing deterministic without fonts/deps.
  const left = label.length * 7 + 16, right = value.length * 7 + 16, width = left + right;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20" role="img" aria-label="${escape(alt)}"><title>${escape(alt)}</title><clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath><g clip-path="url(#r)"><path fill="#34424d" d="M0 0h${left}v20H0z"/><path fill="#72551f" d="M${left} 0h${right}v20H${left}z"/></g><g fill="#fff" text-anchor="middle" font-family="DejaVu Sans Mono,monospace" font-size="11"><text x="${left / 2}" y="14">${label}</text><text x="${left + right / 2}" y="14">${escape(value)}</text></g></svg>`;
}

export function badgeSnippets(providerSlug, badge) {
  const image = `${SITE}/badges/${badge.slug}.svg`;
  const link = new URL(`/p/${providerSlug}/${badge.data ? 'results/' : ''}`, SITE);
  link.search = 'utm_source=badge&utm_medium=embed&utm_campaign=vendor_badge';
  return { image, link: link.href,
    markdown: `[![${badge.alt}](${image})](${link.href})`,
    html: `<a href="${escape(link.href)}"><img src="${image}" alt="${escape(badge.alt)}" height="20"></a>` };
}
