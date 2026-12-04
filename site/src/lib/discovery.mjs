import { reviewedChanges } from './reviewed-changes.mjs';

export function readDiscovery() { return { releases: [], attention: [], discussions: [], unavailable: [], collected_at: null }; }

export function withReleaseReviews(releases, reviews, today = new Date().toISOString().slice(0, 10)) {
  return releases.map(release => {
    const review = Object.hasOwn(reviews, release.url) && reviews[release.url];
    if (!review) return release;
    const { reviewed_at, change, audience, impact } = review;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewed_at) || !Number.isFinite(Date.parse(reviewed_at))
      || new Date(reviewed_at).toISOString().slice(0, 10) !== reviewed_at
      || reviewed_at < release.published_at.slice(0, 10) || reviewed_at > today
      || ![change, audience, impact].every(value => typeof value === 'string' && value.trim())) {
      throw new Error(`Invalid discovery release review for ${release.id}`);
    }
    return { ...release, review: { reviewed_at, change, audience, impact } };
  });
}

export function reviewedDiscovery(changes, now = new Date()) {
  const since = new Date(+now - 14 * 86400000).toISOString().slice(0, 10);
  return reviewedChanges(changes, now).providers.filter(change => change.date >= since);
}

export function newsletterDiscovery(discovery, weeklyReleases) {
  const canonical = value => {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) {
        return url.origin + url.pathname.replace(/\/$/, '');
      }
    } catch { /* A malformed link cannot become a candidate. */ }
    return null;
  };
  const seen = new Set();
  const reviewed = [];
  const candidates = [];
  for (const item of [...discovery.filter(item => item.review), ...discovery.filter(item => !item.review), ...weeklyReleases]) {
    const link = canonical(item.url);
    if (!link || seen.has(link)) continue;
    seen.add(link);
    (item.review ? reviewed : candidates).push({ ...item, url: link });
  }
  return { reviewed: reviewed.slice(0, 8), candidates: candidates.slice(0, 8) };
}
