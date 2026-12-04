import { feedEntries } from './feed.mjs';

// Share the feed's saved counts, timings and coverage disclosures. Directory
// activity must not displace the most recently published benchmark week.
export function latestNewsletterWeek(snapshots, options = {}) {
  return feedEntries(snapshots, [], [], { ...options, limit: Math.max(1, snapshots.length) })
    .sort((a, b) => b.url.localeCompare(a.url))[0] ?? null;
}
